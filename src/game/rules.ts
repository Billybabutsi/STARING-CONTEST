import type {
  Achievement,
  CosmeticEffect,
  CosmeticEffectId,
  LossPayload,
  LossReason,
  MatchHistoryEntry,
  RankInfo,
  RankTier,
  RivalryRecord,
  RoundOutcome,
  UserProfile,
} from '../types/game';

export const STARTING_ELO = 1000;
export const ELO_WIN_DELTA = 25;
export const ELO_LOSS_DELTA = -20;

/**
 * Edge-case window: if both players trigger a loss event within 200ms of each
 * other, the round is ruled a draw (no ELO change) and replayed.
 */
export const SIMULTANEOUS_DRAW_MS = 200;

/**
 * Resolution grace window: wait slightly longer than SIMULTANEOUS_DRAW_MS after
 * the first loss arrives so a concurrent opponent loss has time to land.
 */
export const LOSS_SETTLE_BUFFER_MS = 260;

/**
 * Opponent disconnect grace period: 3 seconds after stale heartbeat.
 */
export const DISCONNECT_GRACE_MS = 3000;

/**
 * Fast round result display duration (< 1.5 seconds per spec).
 */
export const ROUND_RESULT_DISPLAY_MS = 1400;

/**
 * Sensible maximum round duration (90s) so players never force eyes through pain.
 */
export const MAX_ROUND_DURATION_MS = 90_000;

export const RANK_LADDER: Array<{ tier: RankTier; title: string; minElo: number }> = [
  { tier: 'Bronze', title: 'The Initiate', minElo: 0 },
  { tier: 'Silver', title: 'The Observer', minElo: 1100 },
  { tier: 'Gold', title: 'The Focused', minElo: 1300 },
  { tier: 'Platinum', title: 'The Unbroken', minElo: 1500 },
  { tier: 'Diamond', title: 'The Dominant', minElo: 1700 },
  { tier: 'Master', title: 'The Elite', minElo: 1950 },
  { tier: 'Grandmaster', title: 'The Untouchable', minElo: 2250 },
];

export const COSMETIC_EFFECTS: CosmeticEffect[] = [
  {
    id: 'the_stare',
    name: 'The Stare',
    description: 'Subtle platinum framing reticle around your arena camera.',
    unlockHint: 'Available to all competitors',
  },
  {
    id: 'the_challenger',
    name: 'The Challenger',
    description: 'Crisp metallic sweep during the versus matchup entrance.',
    unlockHint: 'Win 1 match or reach Silver',
  },
  {
    id: 'the_intimidator',
    name: 'The Intimidator',
    description: 'Champagne-gold highlight aura on victory screens.',
    unlockHint: 'Achieve a 3-win streak or reach Gold',
  },
  {
    id: 'the_unbreakable',
    name: 'The Unbreakable',
    description: 'Obsidian prestige ring signifying prolonged composure.',
    unlockHint: 'Reach Platinum or hold a 5-win streak',
  },
];

export function getRankForElo(elo: number): RankInfo {
  const safeElo = Math.max(0, Math.round(elo));
  let currentIndex = 0;

  for (let i = 0; i < RANK_LADDER.length; i += 1) {
    if (safeElo >= RANK_LADDER[i].minElo) {
      currentIndex = i;
    }
  }

  const current = RANK_LADDER[currentIndex];
  const next = RANK_LADDER[currentIndex + 1] ?? null;

  if (!next) {
    return {
      tier: current.tier,
      title: current.title,
      minElo: current.minElo,
      nextTier: null,
      nextTierTitle: null,
      nextTierElo: null,
      progressPct: 100,
    };
  }

  const span = next.minElo - current.minElo;
  const progress = Math.max(0, Math.min(100, Math.round(((safeElo - current.minElo) / span) * 100)));

  return {
    tier: current.tier,
    title: current.title,
    minElo: current.minElo,
    nextTier: next.tier,
    nextTierTitle: next.title,
    nextTierElo: next.minElo,
    progressPct: progress,
  };
}

export function getHighestRankReached(profile: Pick<UserProfile, 'elo'>, history: MatchHistoryEntry[]): RankInfo {
  let maxElo = profile.elo;
  for (const entry of history) {
    if (entry.eloAfter > maxElo) {
      maxElo = entry.eloAfter;
    }
  }
  return getRankForElo(maxElo);
}

export function getWinPercentage(profile: Pick<UserProfile, 'wins' | 'losses' | 'draws'>): number {
  const total = profile.wins + profile.losses + profile.draws;
  if (total === 0) return 0;
  return Math.round((profile.wins / total) * 100);
}

export function getUnlockedCosmetics(
  profile: Pick<UserProfile, 'elo' | 'wins' | 'bestStreak'> | null
): Record<CosmeticEffectId, boolean> {
  if (!profile) {
    return {
      the_stare: true,
      the_challenger: false,
      the_intimidator: false,
      the_unbreakable: false,
    };
  }
  return {
    the_stare: true,
    the_challenger: profile.wins >= 1 || profile.elo >= 1100,
    the_intimidator: profile.bestStreak >= 3 || profile.elo >= 1300,
    the_unbreakable: profile.bestStreak >= 5 || profile.elo >= 1500,
  };
}

export function computeAchievements(
  profile: Pick<UserProfile, 'elo' | 'wins' | 'losses' | 'draws' | 'bestStreak'> | null,
  history: MatchHistoryEntry[]
): Achievement[] {
  const totalMatches = profile ? profile.wins + profile.losses + profile.draws : 0;
  const maxElo = profile
    ? Math.max(profile.elo, ...history.map((h) => h.eloAfter))
    : 1000;
  const rivalries = computeRivalries(history);
  const hasRivalWins = rivalries.some((r) => r.wins >= 2);
  const hasPerfectMatch = history.some((h) => h.result === 'win' && h.myScore === 2 && h.opponentScore === 0);

  return [
    {
      id: 'first_stare',
      title: 'The First Stare',
      description: 'Complete your first ranked engagement in the arena.',
      unlocked: totalMatches >= 1 || history.length >= 1,
    },
    {
      id: 'unbroken',
      title: 'Unbroken',
      description: 'Win five consecutive matches without yielding.',
      unlocked: (profile?.bestStreak ?? 0) >= 5,
    },
    {
      id: 'champion',
      title: 'The Champion',
      description: 'Ascend to Gold — The Focused (1300+ rating).',
      unlocked: maxElo >= 1300,
    },
    {
      id: 'dominant',
      title: 'The Dominant',
      description: 'Ascend to Diamond — The Dominant (1700+ rating).',
      unlocked: maxElo >= 1700,
    },
    {
      id: 'rival',
      title: 'The Rival',
      description: 'Defeat the same competitor multiple times.',
      unlocked: hasRivalWins,
    },
    {
      id: 'perfect_match',
      title: 'The Perfect Match',
      description: 'Claim a 2–0 victory without dropping a single round.',
      unlocked: hasPerfectMatch,
    },
  ];
}

export function computeRivalries(history: MatchHistoryEntry[]): RivalryRecord[] {
  const map = new Map<string, RivalryRecord>();
  for (const entry of history) {
    const key = entry.opponentName;
    const current = map.get(key) ?? {
      opponentName: key,
      wins: 0,
      losses: 0,
      draws: 0,
      matches: 0,
    };
    current.matches += 1;
    if (entry.result === 'win') current.wins += 1;
    else if (entry.result === 'loss') current.losses += 1;
    else current.draws += 1;
    map.set(key, current);
  }

  return Array.from(map.values()).sort((a, b) => b.matches - a.matches);
}

export function getPressureLevel(elapsedMs: number): {
  phase: 'calm' | 'focused' | 'critical';
  intensity: number;
  label: string;
} {
  const clamped = Math.max(0, elapsedMs);
  const intensity = Math.min(1, clamped / 45_000);
  if (clamped < 15_000) {
    return { phase: 'calm', intensity, label: 'CALM' };
  }
  if (clamped < 35_000) {
    return { phase: 'focused', intensity, label: 'PRESSURE RISING' };
  }
  return { phase: 'critical', intensity, label: 'CRITICAL TENSION' };
}

export function getRoundChapterInfo(
  currentRound: number,
  p1Score: number,
  p2Score: number
): {
  heading: string;
  subtitle: string;
  isDecider: boolean;
} {
  const isDecider = p1Score === 1 && p2Score === 1;
  if (isDecider) {
    return {
      heading: 'FINAL ROUND.',
      subtitle: 'NO SECOND CHANCES.',
      isDecider: true,
    };
  }
  if (currentRound === 1) {
    return {
      heading: 'ROUND ONE',
      subtitle: 'THE OPENING STARE',
      isDecider: false,
    };
  }
  if (currentRound === 2) {
    return {
      heading: 'ROUND TWO',
      subtitle: 'THE PRESSURE TEST',
      isDecider: false,
    };
  }
  return {
    heading: `ROUND ${String(currentRound).padStart(2, '0')}`,
    subtitle: 'THE FINAL DUEL',
    isDecider: false,
  };
}

export function calculateMatchEloUpdate(
  profile: Pick<UserProfile, 'elo' | 'wins' | 'losses' | 'draws' | 'streak' | 'bestStreak'>,
  result: 'win' | 'loss' | 'draw'
): {
  elo: number;
  eloDelta: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
} {
  if (result === 'win') {
    const newStreak = profile.streak + 1;
    const newElo = Math.min(5000, profile.elo + ELO_WIN_DELTA);
    return {
      elo: newElo,
      eloDelta: newElo - profile.elo,
      wins: profile.wins + 1,
      losses: profile.losses,
      draws: profile.draws,
      streak: newStreak,
      bestStreak: Math.max(profile.bestStreak, newStreak),
    };
  }

  if (result === 'loss') {
    const newElo = Math.max(0, profile.elo + ELO_LOSS_DELTA);
    return {
      elo: newElo,
      eloDelta: newElo - profile.elo,
      wins: profile.wins,
      losses: profile.losses + 1,
      draws: profile.draws,
      streak: 0,
      bestStreak: profile.bestStreak,
    };
  }

  return {
    elo: profile.elo,
    eloDelta: 0,
    wins: profile.wins,
    losses: profile.losses,
    draws: profile.draws + 1,
    streak: profile.streak,
    bestStreak: profile.bestStreak,
  };
}

export function resolveRoundFromLosses(params: {
  player1Id: string;
  player2Id: string;
  currentRound: number;
  p1Score: number;
  p2Score: number;
  p1Loss: LossPayload | null;
  p2Loss: LossPayload | null;
  resolvedAtMs: number;
}): {
  status: 'round_over' | 'completed';
  p1Score: number;
  p2Score: number;
  winnerId: string;
  lastRoundOutcome: RoundOutcome;
} | null {
  const {
    player1Id,
    player2Id,
    currentRound,
    p1Score,
    p2Score,
    p1Loss,
    p2Loss,
    resolvedAtMs,
  } = params;

  if (!p1Loss && !p2Loss) {
    return null;
  }

  if (p1Loss && p2Loss) {
    const deltaMs = Math.abs(p1Loss.clientTs - p2Loss.clientTs);
    if (deltaMs <= SIMULTANEOUS_DRAW_MS) {
      return {
        status: 'round_over',
        p1Score,
        p2Score,
        winnerId: '',
        lastRoundOutcome: {
          roundNumber: currentRound,
          winnerId: 'draw',
          loserId: 'draw',
          reason: `Simultaneous break (${deltaMs}ms apart)`,
          resolvedAtMs,
        },
      };
    }

    const p1LostFirst = p1Loss.clientTs < p2Loss.clientTs;
    if (p1LostFirst) {
      const nextP2Score = p2Score + 1;
      const matchWon = nextP2Score >= 2;
      return {
        status: matchWon ? 'completed' : 'round_over',
        p1Score,
        p2Score: nextP2Score,
        winnerId: matchWon ? player2Id : '',
        lastRoundOutcome: {
          roundNumber: currentRound,
          winnerId: player2Id,
          loserId: player1Id,
          reason: p1Loss.reason,
          resolvedAtMs,
        },
      };
    } else {
      const nextP1Score = p1Score + 1;
      const matchWon = nextP1Score >= 2;
      return {
        status: matchWon ? 'completed' : 'round_over',
        p1Score: nextP1Score,
        p2Score,
        winnerId: matchWon ? player1Id : '',
        lastRoundOutcome: {
          roundNumber: currentRound,
          winnerId: player1Id,
          loserId: player2Id,
          reason: p2Loss.reason,
          resolvedAtMs,
        },
      };
    }
  }

  if (p1Loss) {
    const nextP2Score = p2Score + 1;
    const matchWon = nextP2Score >= 2;
    return {
      status: matchWon ? 'completed' : 'round_over',
      p1Score,
      p2Score: nextP2Score,
      winnerId: matchWon ? player2Id : '',
      lastRoundOutcome: {
        roundNumber: currentRound,
        winnerId: player2Id,
        loserId: player1Id,
        reason: p1Loss.reason,
        resolvedAtMs,
      },
    };
  }

  const nextP1Score = p1Score + 1;
  const matchWon = nextP1Score >= 2;
  return {
    status: matchWon ? 'completed' : 'round_over',
    p1Score: nextP1Score,
    p2Score,
    winnerId: matchWon ? player1Id : '',
    lastRoundOutcome: {
      roundNumber: currentRound,
      winnerId: player1Id,
      loserId: player2Id,
      reason: p2Loss!.reason,
      resolvedAtMs,
    },
  };
}

export function formatRoundTimer(elapsedMs: number): string {
  const safe = Math.max(0, elapsedMs);
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatRoundTimerWithTenths(elapsedMs: number): string {
  const safe = Math.max(0, elapsedMs);
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatLossHeadline(reason: string, didILose: boolean, isDraw: boolean): string {
  if (isDraw) {
    return 'Simultaneous Break — Round Draw';
  }
  const actor = didILose ? 'Your' : "Rival's";
  switch (reason as LossReason) {
    case 'blink':
      return didILose ? 'Break Detected · Blink' : 'Rival Blinked';
    case 'smile':
      return didILose ? 'Break Detected · Smile' : 'Rival Smiled';
    case 'lookaway':
      return didILose ? 'Break Detected · Gaze Lost' : 'Rival Looked Away';
    case 'disconnect':
      return `${actor} connection dropped`;
    default:
      return reason;
  }
}

export function generateDefaultHandle(): string {
  const adjectives = ['Iron', 'Obsidian', 'Steely', 'Frozen', 'Silent', 'Stoic', 'Shadow', 'Sovereign'];
  const nouns = ['Gaze', 'Watcher', 'Stare', 'Iris', 'Focus', 'Viper', 'Hawk', 'Glare'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)];
  const noun = nouns[Math.floor(Math.random() * nouns.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${adj}${noun}-${num}`;
}
