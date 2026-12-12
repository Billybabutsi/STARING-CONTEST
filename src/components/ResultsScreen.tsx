import { useState } from 'react';
import { ArrowLeft, Check, Copy, Download, Loader2, RotateCcw, Swords } from 'lucide-react';
import {
  computeAchievements,
  formatRoundTimer,
  getRankForElo,
} from '../game/rules';
import type {
  MatchDoc,
  MatchHistoryEntry,
  RivalryRecord,
  UserProfile,
} from '../types/game';
import { soundEngine } from '../utils/sound';
import { RankBadge } from './RankBadge';

interface ResultsScreenProps {
  match: MatchDoc;
  profile: UserProfile | null;
  history: MatchHistoryEntry[];
  rivalry: RivalryRecord | null;
  myUid: string;
  eloDelta: number | null;
  onRematch: () => Promise<void>;
  onFindNewMatch: () => void;
  onReturnToLobby: () => void;
}

export function ResultsScreen({
  match,
  profile,
  history,
  rivalry,
  myUid,
  eloDelta,
  onRematch,
  onFindNewMatch,
  onReturnToLobby,
}: ResultsScreenProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);

  const isPlayer1 = match.player1Id === myUid;
  const didWin = match.winnerId === myUid;
  const myName = isPlayer1 ? match.player1Name : match.player2Name;
  const oppName = isPlayer1 ? match.player2Name : match.player1Name;
  const myScore = isPlayer1 ? match.p1Score : match.p2Score;
  const oppScore = isPlayer1 ? match.p2Score : match.p1Score;
  const iRequestedRematch = isPlayer1 ? match.p1Rematch : match.p2Rematch;
  const oppRequestedRematch = isPlayer1 ? match.p2Rematch : match.p1Rematch;

  const currentElo = profile?.elo ?? (isPlayer1 ? match.player1Elo : match.player2Elo);
  const rankInfo = getRankForElo(currentElo);
  const resolvedDelta = match.isPractice ? 0 : (eloDelta ?? (didWin ? 25 : -20));

  const durationMs =
    match.roundStartedAtMs > 0 && match.lastRoundOutcome?.resolvedAtMs
      ? Math.max(1000, match.lastRoundOutcome.resolvedAtMs - match.roundStartedAtMs)
      : 18_000;

  const unlockedAchievements = computeAchievements(profile, history).filter((a) => a.unlocked);

  const summaryReason = (() => {
    if (match.forfeitBy) {
      return match.forfeitBy === myUid
        ? 'You yielded the match.'
        : `${oppName} left the arena — victory awarded.`;
    }
    const reason = match.lastRoundOutcome?.reason;
    if (reason === 'blink') return didWin ? `${oppName} blinked first.` : 'Your gaze broke on a blink.';
    if (reason === 'smile') return didWin ? `${oppName} cracked a smile.` : 'Your expression broke on a smile.';
    if (reason === 'lookaway') return didWin ? `${oppName} looked away.` : 'Your gaze drifted from the center.';
    return 'Engagement complete.';
  })();

  const handleCopyShareCard = async () => {
    const text = [
      `STARE DUEL — ${didWin ? 'VICTORY' : 'DEFEAT'}`,
      `${myName} ${myScore} — ${oppScore} ${oppName}`,
      match.isPractice
        ? 'Mode: Practice Arena'
        : `Rating: ${currentElo} (${resolvedDelta >= 0 ? `+${resolvedDelta}` : resolvedDelta}) · ${rankInfo.tier} (${rankInfo.title})`,
      `Streak: ${profile?.streak ?? 0} · Match #${match.id.slice(0, 8).toUpperCase()}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      soundEngine.playMenuSelect();
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadShareGraphic = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 630;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#090B10';
    ctx.fillRect(0, 0, 1200, 630);

    // Subtle prestige border
    ctx.strokeStyle = didWin ? '#D6B46A' : '#FF3D59';
    ctx.lineWidth = 3;
    ctx.strokeRect(32, 32, 1136, 566);

    ctx.fillStyle = '#D6B46A';
    ctx.font = '600 18px sans-serif';
    ctx.fillText('STARE DUEL · OFFICIAL MATCH RESULT', 72, 92);

    ctx.fillStyle = didWin ? '#D6B46A' : '#FF3D59';
    ctx.font = '700 68px sans-serif';
    ctx.fillText(didWin ? 'VICTORY.' : 'DEFEAT.', 72, 180);

    ctx.fillStyle = '#DCE1E8';
    ctx.font = '400 24px sans-serif';
    ctx.fillText(
      didWin ? 'THE STARE REMAINS UNBROKEN.' : 'YOUR GAZE BROKE FIRST.',
      72,
      222
    );

    ctx.fillStyle = '#141820';
    ctx.fillRect(72, 270, 1056, 180);

    ctx.fillStyle = '#DCE1E8';
    ctx.font = '700 40px sans-serif';
    ctx.fillText(`${myName}   ${myScore} — ${oppScore}   ${oppName}`, 108, 345);

    ctx.fillStyle = '#8E97A6';
    ctx.font = '500 22px sans-serif';
    ctx.fillText(
      `${rankInfo.tier} (${rankInfo.title})  ·  Rating ${currentElo} (${resolvedDelta >= 0 ? `+${resolvedDelta}` : resolvedDelta})  ·  Streak ${profile?.streak ?? 0}`,
      108,
      405
    );

    ctx.fillStyle = '#646D7C';
    ctx.font = '400 18px sans-serif';
    ctx.fillText(`Match ID: ${match.id.slice(0, 10).toUpperCase()}  ·  Duration ${formatRoundTimer(durationMs)}`, 72, 540);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `stare-duel-${match.id.slice(0, 8)}.png`;
    a.click();
    soundEngine.playMenuSelect();
  };

  return (
    <main className="min-h-screen bg-obsidian-arena text-[#DCE1E8] flex items-center justify-center p-4 sm:p-8 relative overflow-hidden">
      <div className="bg-obsidian-grain pointer-events-none fixed inset-0" aria-hidden="true" />

      {/* Champagne-Gold Illumination on Victory */}
      {didWin && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0"
          style={{
            background: 'radial-gradient(circle at 50% 25%, rgba(214, 180, 106, 0.16), transparent 62%)',
          }}
        />
      )}

      <div
        className={`relative z-10 max-w-2xl w-full panel-carbon rounded-lg p-6 sm:p-9 space-y-7 animate-stage-enter ${
          didWin ? 'border-[#D6B46A]/65 animate-light-sweep overflow-hidden' : 'border-[#FF3D59]/45'
        }`}
      >
        {/* Headline & Rank Emblem */}
        <div className="text-center space-y-4">
          <div className="flex justify-center">
            <RankBadge tier={rankInfo.tier} size="xl" elevated={didWin} />
          </div>
          <div className="space-y-1.5">
            <p className="text-[11px] tracking-[0.26em] uppercase text-[#8E97A6]">
              {match.isPractice ? 'Practice Session Complete' : 'Official Match Result'}
            </p>
            <h1
              data-testid="match-outcome-heading"
              className={`font-display text-5xl sm:text-6xl font-bold tracking-tight ${
                didWin ? 'text-[#D6B46A]' : 'text-[#FF3D59]'
              }`}
            >
              {didWin ? 'VICTORY.' : 'DEFEAT.'}
            </h1>
            <p className="text-sm font-medium tracking-wider uppercase text-[#DCE1E8]">
              {didWin ? 'THE STARE REMAINS UNBROKEN.' : 'YOUR GAZE BROKE FIRST.'}
            </p>
            <p className="text-xs text-[#8E97A6]">{summaryReason}</p>
          </div>
        </div>

        {/* Official Match Result Graphic Card */}
        <section className="bg-[#090B10] border border-[#DCE1E8]/12 rounded-md p-5 space-y-4">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.18em] text-[#646D7C]">
            <span>{myName} vs {oppName}</span>
            <span className="font-tabular">ID {match.id.slice(0, 8).toUpperCase()}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center sm:text-left">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#8E97A6]">Final Score</div>
              <div className="font-display font-tabular text-2xl font-bold text-[#DCE1E8] mt-0.5">
                {myScore} — {oppScore}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#8E97A6]">Rating Change</div>
              <div
                data-testid="elo-delta"
                className={`font-display font-tabular text-2xl font-bold mt-0.5 ${
                  resolvedDelta > 0
                    ? 'text-[#D6B46A]'
                    : resolvedDelta < 0
                    ? 'text-[#FF3D59]'
                    : 'text-[#DCE1E8]'
                }`}
              >
                {match.isPractice
                  ? 'Unranked'
                  : resolvedDelta >= 0
                  ? `+${resolvedDelta}`
                  : resolvedDelta}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#8E97A6]">New Rating</div>
              <div className="font-display font-tabular text-2xl font-bold text-[#DCE1E8] mt-0.5">
                {currentElo}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#8E97A6]">Win Streak</div>
              <div className="font-display font-tabular text-2xl font-bold text-[#D6B46A] mt-0.5">
                {profile?.streak ?? 0}
              </div>
            </div>
          </div>

          {/* Exact Rank Progression Bar */}
          <div className="space-y-1.5 border-t border-[#DCE1E8]/10 pt-3">
            <div className="flex items-center justify-between text-xs font-tabular">
              <span className="text-[#DCE1E8] font-medium">
                {rankInfo.tier} · {rankInfo.title}
              </span>
              <span className="text-[#8E97A6]">
                {rankInfo.nextTier && rankInfo.nextTierElo !== null
                  ? `${Math.max(0, rankInfo.nextTierElo - currentElo)} pts to ${rankInfo.nextTier}`
                  : 'Highest Tier Reached'}
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#141820] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#DCE1E8]/70 to-[#D6B46A]"
                style={{ width: `${rankInfo.progressPct}%` }}
              />
            </div>
          </div>

          {rivalry && rivalry.matches >= 2 && (
            <div className="text-xs text-[#D6B46A] border-t border-[#DCE1E8]/10 pt-2.5 flex justify-between">
              <span>RIVALRY UPDATE VS {oppName.toUpperCase()}</span>
              <span className="font-tabular font-semibold">
                {rivalry.wins >= rivalry.losses
                  ? `YOU LEAD ${rivalry.wins}–${rivalry.losses}`
                  : `TRAILING ${rivalry.wins}–${rivalry.losses}`}
              </span>
            </div>
          )}

          {unlockedAchievements.length > 0 && (
            <div className="text-xs text-[#8E97A6] border-t border-[#DCE1E8]/10 pt-2.5 flex items-center justify-between">
              <span>Unlocked Honor</span>
              <span className="text-[#D6B46A] font-medium">
                {unlockedAchievements[unlockedAchievements.length - 1].title}
              </span>
            </div>
          )}

          {/* Share Card Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleCopyShareCard()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#DCE1E8]/15 hover:border-[#D6B46A] text-[11px] text-[#DCE1E8] transition-colors"
            >
              {copiedSummary ? <Check className="w-3.5 h-3.5 text-[#D6B46A]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedSummary ? 'Result Copied' : 'Share Result'}
            </button>
            <button
              type="button"
              onClick={handleDownloadShareGraphic}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#DCE1E8]/15 hover:border-[#D6B46A] text-[11px] text-[#DCE1E8] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Save Result Card
            </button>
          </div>
        </section>

        {oppRequestedRematch && !iRequestedRematch && (
          <p className="text-center text-xs tracking-wider uppercase text-[#D6B46A]">
            {oppName} has requested a rematch
          </p>
        )}

        {/* Primary REMATCH? & Secondary Actions */}
        <div className="space-y-3">
          {!match.forfeitBy && (
            <button
              type="button"
              onClick={() => void onRematch()}
              disabled={iRequestedRematch}
              className="btn-arena-primary w-full inline-flex items-center justify-center gap-2.5 py-4 px-6 rounded-md text-sm font-display font-semibold tracking-[0.2em] uppercase text-[#DCE1E8] disabled:opacity-50"
            >
              {iRequestedRematch ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#D6B46A]" />
                  Waiting for {oppName}...
                </>
              ) : (
                <>
                  <RotateCcw className="w-4 h-4 text-[#FF3D59]" />
                  Rematch?
                </>
              )}
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                soundEngine.playMenuSelect();
                onFindNewMatch();
              }}
              className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-[#090B10] border border-[#DCE1E8]/15 hover:border-[#DCE1E8]/40 text-xs font-medium uppercase tracking-wider text-[#DCE1E8] transition-colors whitespace-nowrap"
            >
              <Swords className="w-4 h-4 text-[#FF3D59]" />
              Find New Rival
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playMenuSelect();
                onReturnToLobby();
              }}
              className="inline-flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-[#090B10] border border-[#DCE1E8]/15 hover:border-[#DCE1E8]/40 text-xs font-medium uppercase tracking-wider text-[#8E97A6] hover:text-[#DCE1E8] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Return to Lobby
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
