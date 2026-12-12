export type RankTier =
  | 'Bronze'
  | 'Silver'
  | 'Gold'
  | 'Platinum'
  | 'Diamond'
  | 'Master'
  | 'Grandmaster';

export interface RankInfo {
  tier: RankTier;
  title: string;
  minElo: number;
  nextTier: RankTier | null;
  nextTierTitle: string | null;
  nextTierElo: number | null;
  progressPct: number;
}

export type CosmeticEffectId =
  | 'the_stare'
  | 'the_challenger'
  | 'the_intimidator'
  | 'the_unbreakable';

export interface CosmeticEffect {
  id: CosmeticEffectId;
  name: string;
  description: string;
  unlockHint: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
}

export interface RivalryRecord {
  opponentName: string;
  wins: number;
  losses: number;
  draws: number;
  matches: number;
}

export type LossReason = 'blink' | 'smile' | 'lookaway' | 'disconnect';

export type GameScreenState =
  | 'onboarding'
  | 'title'
  | 'queuing'
  | 'countdown'
  | 'playing'
  | 'round_over'
  | 'gameover';

export type LobbyTab = 'arena' | 'rankings' | 'history' | 'friends' | 'practice';

export interface ArenaSettings {
  masterVolume: number;
  effectsVolume: number;
  tensionVolume: number;
  muted: boolean;
  reducedIntensity: boolean;
  selectedCosmetic: CosmeticEffectId;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MatchHistoryEntry {
  matchId: string;
  ownerId: string;
  opponentName: string;
  result: 'win' | 'loss' | 'draw';
  eloDelta: number;
  eloAfter: number;
  myScore: number;
  opponentScore: number;
  winReason: string;
  endedAt?: unknown;
}

export interface QueueEntry {
  uid: string;
  displayName: string;
  elo: number;
  status: 'waiting' | 'matched';
  matchId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LossPayload {
  reason: LossReason;
  clientTs: number;
}

export interface RoundOutcome {
  roundNumber: number;
  winnerId: string; // player UID or 'draw'
  loserId: string; // player UID or 'draw'
  reason: string;
  resolvedAtMs: number;
}

export interface MatchDoc {
  id: string;
  player1Id: string;
  player2Id: string;
  player1Name: string;
  player2Name: string;
  player1Elo: number;
  player2Elo: number;
  status: 'countdown' | 'active' | 'round_over' | 'completed';
  currentRound: number;
  p1Score: number;
  p2Score: number;
  p1Ready: boolean;
  p2Ready: boolean;
  p1LastSeenAt?: { toMillis: () => number } | null;
  p2LastSeenAt?: { toMillis: () => number } | null;
  roundStartedAtMs: number;
  p1Loss: LossPayload | null;
  p2Loss: LossPayload | null;
  lastRoundOutcome: RoundOutcome | null;
  winnerId: string;
  forfeitBy: string;
  p1Rematch: boolean;
  p2Rematch: boolean;
  rematchMatchId: string;
  isPractice?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FaceDetectionMetrics {
  faceDetected: boolean;
  faceCentered: boolean;
  ear: number;
  leftEar: number;
  rightEar: number;
  smileScore: number;
  mar: number;
  headYawDeg: number;
  blinkHeldMs: number;
  smileHeldMs: number;
  lookAwayHeldMs: number;
  activeLoss: LossReason | null;
  lastDetectedEvent: { reason: LossReason; atMs: number } | null;
}

export type CameraPermissionState =
  | 'idle'
  | 'initializing'
  | 'granted'
  | 'error';
