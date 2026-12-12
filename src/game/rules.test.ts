import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMatchEloUpdate,
  computeAchievements,
  computeRivalries,
  formatLossHeadline,
  formatRoundTimer,
  formatRoundTimerWithTenths,
  getPressureLevel,
  getRankForElo,
  getRoundChapterInfo,
  getWinPercentage,
  resolveRoundFromLosses,
} from './rules';

test('getRankForElo assigns all 7 Obsidian Arena tiers accurately', () => {
  assert.equal(getRankForElo(0).tier, 'Bronze');
  assert.equal(getRankForElo(0).title, 'The Initiate');
  assert.equal(getRankForElo(1100).tier, 'Silver');
  assert.equal(getRankForElo(1300).tier, 'Gold');
  assert.equal(getRankForElo(1500).tier, 'Platinum');
  assert.equal(getRankForElo(1700).tier, 'Diamond');
  assert.equal(getRankForElo(1950).tier, 'Master');
  assert.equal(getRankForElo(2250).tier, 'Grandmaster');
  assert.equal(getRankForElo(2500).progressPct, 100);
});

test('calculateMatchEloUpdate applies +25 on win, -20 on loss, and tracks streak', () => {
  const base = {
    elo: 1000,
    wins: 2,
    losses: 1,
    draws: 0,
    streak: 2,
    bestStreak: 2,
  };

  const won = calculateMatchEloUpdate(base, 'win');
  assert.equal(won.elo, 1025);
  assert.equal(won.eloDelta, 25);
  assert.equal(won.wins, 3);
  assert.equal(won.streak, 3);
  assert.equal(won.bestStreak, 3);

  const lost = calculateMatchEloUpdate(won, 'loss');
  assert.equal(lost.elo, 1005);
  assert.equal(lost.eloDelta, -20);
  assert.equal(lost.losses, 2);
  assert.equal(lost.streak, 0);
  assert.equal(lost.bestStreak, 3);
});

test('resolveRoundFromLosses awards round and completes match at 2 wins', () => {
  const r1 = resolveRoundFromLosses({
    player1Id: 'p1',
    player2Id: 'p2',
    currentRound: 1,
    p1Score: 0,
    p2Score: 0,
    p1Loss: { reason: 'blink', clientTs: 1000 },
    p2Loss: null,
    resolvedAtMs: 1300,
  });

  assert.ok(r1);
  assert.equal(r1.status, 'round_over');
  assert.equal(r1.p2Score, 1);

  const r2 = resolveRoundFromLosses({
    player1Id: 'p1',
    player2Id: 'p2',
    currentRound: 2,
    p1Score: 0,
    p2Score: 1,
    p1Loss: { reason: 'smile', clientTs: 5000 },
    p2Loss: null,
    resolvedAtMs: 5300,
  });

  assert.ok(r2);
  assert.equal(r2.status, 'completed');
  assert.equal(r2.winnerId, 'p2');
});

test('resolveRoundFromLosses declares a draw when both losses occur within 200ms', () => {
  const drawRound = resolveRoundFromLosses({
    player1Id: 'p1',
    player2Id: 'p2',
    currentRound: 2,
    p1Score: 1,
    p2Score: 1,
    p1Loss: { reason: 'blink', clientTs: 2000 },
    p2Loss: { reason: 'smile', clientTs: 2150 },
    resolvedAtMs: 2400,
  });

  assert.ok(drawRound);
  assert.equal(drawRound.status, 'round_over');
  assert.equal(drawRound.lastRoundOutcome.winnerId, 'draw');
});

test('getPressureLevel, getRoundChapterInfo, achievements, and rivalries compute accurately', () => {
  assert.equal(getPressureLevel(5000).phase, 'calm');
  assert.equal(getPressureLevel(20000).phase, 'focused');
  assert.equal(getPressureLevel(42000).phase, 'critical');

  assert.equal(getRoundChapterInfo(1, 0, 0).subtitle, 'THE OPENING STARE');
  assert.equal(getRoundChapterInfo(2, 1, 0).subtitle, 'THE PRESSURE TEST');
  assert.equal(getRoundChapterInfo(3, 1, 1).isDecider, true);

  const history = [
    {
      matchId: 'm1',
      ownerId: 'u1',
      opponentName: 'StoicHawk-101',
      result: 'win' as const,
      eloDelta: 25,
      eloAfter: 1325,
      myScore: 2,
      opponentScore: 0,
      winReason: 'blink',
    },
    {
      matchId: 'm2',
      ownerId: 'u1',
      opponentName: 'StoicHawk-101',
      result: 'win' as const,
      eloDelta: 25,
      eloAfter: 1350,
      myScore: 2,
      opponentScore: 1,
      winReason: 'smile',
    },
  ];

  const rivalries = computeRivalries(history);
  assert.equal(rivalries[0].opponentName, 'StoicHawk-101');
  assert.equal(rivalries[0].wins, 2);

  const achievements = computeAchievements(
    { elo: 1350, wins: 2, losses: 0, draws: 0, bestStreak: 2 },
    history
  );
  assert.equal(achievements.find((a) => a.id === 'first_stare')?.unlocked, true);
  assert.equal(achievements.find((a) => a.id === 'champion')?.unlocked, true);
  assert.equal(achievements.find((a) => a.id === 'rival')?.unlocked, true);
  assert.equal(achievements.find((a) => a.id === 'perfect_match')?.unlocked, true);

  assert.equal(getWinPercentage({ wins: 3, losses: 1, draws: 0 }), 75);
  assert.equal(formatRoundTimer(24000), '00:24');
  assert.equal(formatRoundTimerWithTenths(12340), '00:12.3');
  assert.equal(formatLossHeadline('blink', true, false), 'Break Detected · Blink');
});
