import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, LogOut, Volume2, VolumeX, Wifi } from 'lucide-react';
import {
  DISCONNECT_GRACE_MS,
  formatLossHeadline,
  formatRoundTimer,
  getPressureLevel,
  getRankForElo,
  getRoundChapterInfo,
  LOSS_SETTLE_BUFFER_MS,
  MAX_ROUND_DURATION_MS,
  ROUND_RESULT_DISPLAY_MS,
} from '../game/rules';
import {
  advanceToNextRound,
  forfeitOrClaimDisconnect,
  reportOwnLoss,
  resolveRoundOnServer,
  transitionCountdownToActive,
  updateMatchPresence,
} from '../services/matchSync';
import { useCamera } from '../camera/CameraProvider';
import type {
  ArenaSettings,
  FaceDetectionMetrics,
  LossReason,
  MatchDoc,
  RivalryRecord,
} from '../types/game';
import { soundEngine } from '../utils/sound';
import { CameraFeed } from './CameraFeed';
import { RankBadge } from './RankBadge';

interface DuelArenaProps {
  match: MatchDoc;
  myUid: string;
  myStreak?: number;
  rivalry?: RivalryRecord | null;
  settings: ArenaSettings;
  onToggleMute: () => void;
  onLeaveMatch: () => Promise<void>;
  onMetrics: (metrics: FaceDetectionMetrics) => void;
  onPracticeLoss?: (reason: LossReason, clientTs: number) => void;
  latestMetrics: FaceDetectionMetrics;
}

export function DuelArena({
  match,
  myUid,
  myStreak = 0,
  rivalry = null,
  settings,
  onToggleMute,
  onLeaveMatch,
  onMetrics,
  onPracticeLoss,
  latestMetrics,
}: DuelArenaProps) {
  const { state: cameraState, isVirtual } = useCamera();
  const isPlayer1 = match.player1Id === myUid;
  const myName = isPlayer1 ? match.player1Name : match.player2Name;
  const oppName = isPlayer1 ? match.player2Name : match.player1Name;
  const myElo = isPlayer1 ? match.player1Elo : match.player2Elo;
  const oppElo = isPlayer1 ? match.player2Elo : match.player1Elo;
  const myScore = isPlayer1 ? match.p1Score : match.p2Score;
  const oppScore = isPlayer1 ? match.p2Score : match.p1Score;
  const myReady = isPlayer1 ? match.p1Ready : match.p2Ready;
  const oppReady = isPlayer1 ? match.p2Ready : match.p1Ready;
  const myLoss = isPlayer1 ? match.p1Loss : match.p2Loss;
  const oppLoss = isPlayer1 ? match.p2Loss : match.p1Loss;
  const oppUid = isPlayer1 ? match.player2Id : match.player1Id;
  const oppLastSeenAt = isPlayer1 ? match.p2LastSeenAt : match.p1LastSeenAt;

  const myRank = getRankForElo(myElo);
  const oppRank = getRankForElo(oppElo);

  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [showVersusIntro, setShowVersusIntro] = useState<boolean>(match.currentRound === 1 && match.status === 'countdown');
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [showTelemetry, setShowTelemetry] = useState<boolean>(false);
  const [oppDisconnectGraceSec, setOppDisconnectGraceSec] = useState<number | null>(null);
  const [leaving, setLeaving] = useState<boolean>(false);

  const lastReadySentRef = useRef<boolean | null>(null);
  const lastRoundPlayedRef = useRef<number>(0);
  const lastOutcomeSoundRef = useRef<number>(0);
  const maxDurationReportedRef = useRef<number>(0);

  // Signature Versus Introduction beat at the start of Round 1
  useEffect(() => {
    if (match.currentRound === 1 && match.status === 'countdown') {
      setShowVersusIntro(true);
      const timer = window.setTimeout(() => {
        setShowVersusIntro(false);
      }, 2100);
      return () => window.clearTimeout(timer);
    }
    setShowVersusIntro(false);
  }, [match.id, match.currentRound, match.status]);

  // Sync own faceCentered status + heartbeat every 1200ms (ranked matches)
  useEffect(() => {
    if (match.isPractice || match.status === 'completed') return;

    const sendPresence = (ready: boolean) => {
      lastReadySentRef.current = ready;
      void updateMatchPresence(match.id, isPlayer1, ready);
    };

    if (lastReadySentRef.current !== latestMetrics.faceCentered) {
      sendPresence(latestMetrics.faceCentered);
    }

    const timer = window.setInterval(() => {
      sendPresence(latestMetrics.faceCentered);
    }, 1200);

    return () => window.clearInterval(timer);
  }, [match.id, match.isPractice, match.status, isPlayer1, latestMetrics.faceCentered]);

  // Countdown loop: 3 -> 2 -> 1 -> STARE (after versus intro settles)
  useEffect(() => {
    if (match.status !== 'countdown' || showVersusIntro) {
      setCountdownNum(3);
      return;
    }

    if (!match.isPractice && (!match.p1Ready || !match.p2Ready || !latestMetrics.faceCentered)) {
      setCountdownNum(3);
      return;
    }

    if (match.isPractice && !latestMetrics.faceCentered) {
      setCountdownNum(3);
      return;
    }

    let remaining = 3;
    setCountdownNum(3);
    soundEngine.playCountdownTick();

    const interval = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setCountdownNum(remaining);
        soundEngine.playCountdownTick();
      } else {
        window.clearInterval(interval);
        if (!match.isPractice) {
          if (isPlayer1) {
            void transitionCountdownToActive(match.id);
          } else {
            window.setTimeout(() => {
              void transitionCountdownToActive(match.id);
            }, 250);
          }
        }
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [
    match.id,
    match.isPractice,
    match.status,
    match.currentRound,
    match.p1Ready,
    match.p2Ready,
    latestMetrics.faceCentered,
    isPlayer1,
    showVersusIntro,
  ]);

  // Active round timer + Pressure Field ambient sound bed
  useEffect(() => {
    if (match.status !== 'active') {
      soundEngine.stopTensionBed();
      if (match.status === 'countdown') {
        setElapsedMs(0);
      }
      return;
    }

    if (lastRoundPlayedRef.current !== match.currentRound) {
      lastRoundPlayedRef.current = match.currentRound;
      soundEngine.playRoundStart();
      soundEngine.startTensionBed();
    }

    const startBase = match.roundStartedAtMs || Date.now();
    const tick = window.setInterval(() => {
      const nextElapsed = Math.max(0, Date.now() - startBase);
      setElapsedMs(nextElapsed);
      soundEngine.updateTensionIntensity(getPressureLevel(nextElapsed).intensity);

      // Sensible 90s max endurance cap so players aren't forced through pain
      if (
        !match.isPractice &&
        nextElapsed >= MAX_ROUND_DURATION_MS &&
        maxDurationReportedRef.current !== match.currentRound &&
        !myLoss
      ) {
        maxDurationReportedRef.current = match.currentRound;
        void reportOwnLoss(match.id, isPlayer1, 'lookaway', Date.now());
      }
    }, 80);

    return () => {
      window.clearInterval(tick);
      soundEngine.stopTensionBed();
    };
  }, [match.id, match.isPractice, match.status, match.currentRound, match.roundStartedAtMs, isPlayer1, myLoss]);

  // Trigger round resolution after LOSS_SETTLE_BUFFER_MS
  useEffect(() => {
    if (match.isPractice || match.status !== 'active') return;
    if (!match.p1Loss && !match.p2Loss) return;

    const timer = window.setTimeout(() => {
      void resolveRoundOnServer(match.id);
    }, LOSS_SETTLE_BUFFER_MS);

    return () => window.clearTimeout(timer);
  }, [match.id, match.isPractice, match.status, match.p1Loss, match.p2Loss]);

  // Round result sound & advance
  useEffect(() => {
    if (match.status !== 'round_over') return;

    if (
      match.lastRoundOutcome &&
      lastOutcomeSoundRef.current !== match.lastRoundOutcome.resolvedAtMs
    ) {
      lastOutcomeSoundRef.current = match.lastRoundOutcome.resolvedAtMs;
      if (match.lastRoundOutcome.winnerId === 'draw') {
        soundEngine.playRoundDraw();
      } else if (match.lastRoundOutcome.winnerId === myUid) {
        soundEngine.playRoundWin();
      } else {
        soundEngine.playRoundLoss();
      }
    }

    if (match.isPractice) return;

    const advanceDelay = isPlayer1 ? ROUND_RESULT_DISPLAY_MS : ROUND_RESULT_DISPLAY_MS + 250;
    const timer = window.setTimeout(() => {
      void advanceToNextRound(match.id);
    }, advanceDelay);

    return () => window.clearTimeout(timer);
  }, [match.id, match.isPractice, match.status, match.lastRoundOutcome, isPlayer1, myUid]);

  // Opponent disconnect detection (ranked matches)
  useEffect(() => {
    if (match.isPractice || match.status === 'completed') {
      setOppDisconnectGraceSec(null);
      return;
    }

    const checkInterval = window.setInterval(() => {
      const lastSeenMs = oppLastSeenAt?.toMillis ? oppLastSeenAt.toMillis() : Date.now();
      const staleMs = Date.now() - lastSeenMs;

      if (staleMs > 2200) {
        const remainingGrace = Math.max(0, Math.ceil((2200 + DISCONNECT_GRACE_MS - staleMs) / 1000));
        setOppDisconnectGraceSec(remainingGrace);
        if (staleMs >= 2200 + DISCONNECT_GRACE_MS) {
          void forfeitOrClaimDisconnect(match.id, oppUid, myUid);
        }
      } else {
        setOppDisconnectGraceSec(null);
      }
    }, 500);

    return () => window.clearInterval(checkInterval);
  }, [match.id, match.isPractice, match.status, oppLastSeenAt, oppUid, myUid]);

  const handleLossTriggered = useCallback(
    (reason: LossReason, clientTs: number) => {
      if (match.status !== 'active' || myLoss) return;
      if (match.isPractice) {
        onPracticeLoss?.(reason, clientTs);
      } else {
        void reportOwnLoss(match.id, isPlayer1, reason, clientTs);
      }
    },
    [match.id, match.isPractice, match.status, isPlayer1, myLoss, onPracticeLoss]
  );

  const handleLeaveClick = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      soundEngine.stopTensionBed();
      await onLeaveMatch();
    } finally {
      setLeaving(false);
    }
  };

  const chapter = getRoundChapterInfo(match.currentRound, match.p1Score, match.p2Score);
  const pressure = getPressureLevel(elapsedMs);
  const outcome = match.lastRoundOutcome;
  const isDraw = outcome?.winnerId === 'draw';
  const didILoseRound = outcome?.loserId === myUid;

  const activeBreak =
    Boolean(myLoss) ||
    (match.status === 'round_over' && didILoseRound) ||
    (match.status === 'active' && Boolean(latestMetrics.activeLoss));

  const rivalBreak =
    Boolean(oppLoss) ||
    (match.status === 'round_over' && !isDraw && outcome?.loserId === oppUid);

  const pressureBackdrop =
    chapter.isDecider
      ? 'bg-[#06070B]'
      : pressure.phase === 'critical'
      ? 'bg-[#0B080D]'
      : 'bg-[#090B10]';

  const renderScorePips = (score: number, alignRight = false) => (
    <div className={`flex items-center gap-1.5 ${alignRight ? 'justify-end' : ''}`}>
      {[0, 1].map((idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className={`w-4 h-1.5 rounded-full transition-colors duration-300 ${
            idx < score ? 'bg-[#D6B46A]' : 'bg-[#DCE1E8]/15'
          }`}
        />
      ))}
    </div>
  );

  // Signature Versus Introduction Stage
  if (showVersusIntro) {
    return (
      <main className="min-h-screen bg-[#090B10] text-[#DCE1E8] flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="bg-obsidian-grain pointer-events-none fixed inset-0" aria-hidden="true" />
        <div className="max-w-4xl w-full space-y-10 relative z-10 animate-stage-enter">
          <div className="text-center space-y-2">
            <p className="text-xs tracking-[0.28em] uppercase text-[#D6B46A]">
              {match.isPractice ? 'Practice Engagement' : 'Ranked Matchup'}
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#DCE1E8]">
              YOUR OPPONENT HAS ARRIVED.
            </h1>
            {rivalry && rivalry.matches >= 1 && (
              <p className="text-xs tracking-[0.2em] uppercase text-[#FF3D59]">
                Rival Detected · Head-to-Head {rivalry.wins}–{rivalry.losses}
              </p>
            )}
          </div>

          {/* Horizontal Light Line + Converging Profiles */}
          <div className="relative py-8">
            <div
              aria-hidden="true"
              className="hidden sm:block absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-transparent via-[#DCE1E8]/40 to-transparent"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 relative">
              <div className="panel-carbon rounded-lg p-6 flex items-center gap-5">
                <RankBadge tier={myRank.tier} size="lg" elevated />
                <div className="space-y-1">
                  <div className="text-[11px] uppercase tracking-[0.2em] text-[#8E97A6]">Your Profile</div>
                  <div className="font-display text-2xl font-bold text-[#DCE1E8]">{myName}</div>
                  <div className="text-xs text-[#D6B46A] font-tabular">
                    {myRank.tier} · {myElo} Rating · {myStreak} Streak
                  </div>
                </div>
              </div>

              <div className="panel-carbon rounded-lg p-6 flex items-center justify-between sm:justify-end gap-5 text-left sm:text-right">
                <div className="space-y-1 order-2 sm:order-1">
                  <div className="text-[11px] uppercase tracking-[0.2em] text-[#8E97A6]">Your Rival</div>
                  <div className="font-display text-2xl font-bold text-[#DCE1E8]">{oppName}</div>
                  <div className="text-xs text-[#DCE1E8]/75 font-tabular">
                    {oppRank.tier} · {oppElo} Rating
                  </div>
                </div>
                <div className="order-1 sm:order-2">
                  <RankBadge tier={oppRank.tier} size="lg" />
                </div>
              </div>
            </div>
          </div>

          <div className="text-center space-y-3">
            <p className="font-display text-xl tracking-[0.22em] uppercase text-[#DCE1E8]">
              PREPARE TO STARE.
            </p>
            <button
              type="button"
              onClick={() => setShowVersusIntro(false)}
              className="text-xs text-[#8E97A6] hover:text-[#DCE1E8] underline underline-offset-4"
            >
              Proceed to Arena
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <div
      className={`min-h-screen ${pressureBackdrop} text-[#DCE1E8] flex flex-col justify-between p-4 sm:p-6 relative select-none overflow-hidden transition-colors duration-700 ${
        activeBreak ? 'animate-break-impact' : ''
      }`}
    >
      <div className="bg-obsidian-grain pointer-events-none fixed inset-0" aria-hidden="true" />

      {/* Atmospheric Pressure Field radial glow tied to round duration */}
      {match.status === 'active' && !settings.reducedIntensity && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transition-opacity duration-700"
          style={{
            background:
              pressure.phase === 'critical'
                ? 'radial-gradient(circle at 50% 45%, rgba(255, 61, 89, 0.14), transparent 62%)'
                : pressure.phase === 'focused'
                ? 'radial-gradient(circle at 50% 45%, rgba(214, 180, 106, 0.08), transparent 60%)'
                : 'radial-gradient(circle at 50% 45%, rgba(220, 225, 232, 0.04), transparent 60%)',
          }}
        />
      )}

      {/* Top Arena Header: Chapter, Central Score & Restrained Controls */}
      <header className="relative z-20 max-w-6xl w-full mx-auto flex items-center justify-between gap-4 border-b border-[#DCE1E8]/10 pb-3.5">
        <div className="flex items-center gap-3">
          <span className="font-display text-sm font-semibold tracking-[0.18em] text-[#DCE1E8] uppercase">
            STARE DUEL
          </span>
          <span className="text-xs text-[#8E97A6] hidden sm:inline">
            · {chapter.heading} — {chapter.subtitle}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setShowTelemetry((v) => !v)}
            aria-label="Toggle landmark metrics"
            className={`p-2 rounded-md border transition-colors ${
              showTelemetry
                ? 'border-[#D6B46A] text-[#D6B46A] bg-[#141820]'
                : 'border-[#DCE1E8]/12 text-[#8E97A6] hover:text-[#DCE1E8] bg-[#141820]/60'
            }`}
          >
            <Activity className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={settings.muted ? 'Unmute arena audio' : 'Mute arena audio'}
            className="p-2 rounded-md border border-[#DCE1E8]/12 bg-[#141820]/60 text-[#8E97A6] hover:text-[#DCE1E8] transition-colors"
          >
            {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => void handleLeaveClick()}
            disabled={leaving}
            aria-label="Leave match cleanly"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#DCE1E8]/15 hover:border-[#FF3D59] bg-[#141820]/60 text-xs text-[#DCE1E8] hover:text-[#FF3D59] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{match.isPractice ? 'Exit Practice' : 'Yield Match'}</span>
          </button>
        </div>
      </header>

      {/* Main Arena Stage: Symmetrical Two-Window Layout + Central Tension Indicator */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto flex flex-col justify-center py-5 space-y-5">
        {/* Central Tension Ring & Timer */}
        <div className="flex flex-col items-center justify-center text-center space-y-1">
          <div className="text-[11px] tracking-[0.24em] uppercase text-[#8E97A6]">
            {chapter.isDecider ? (
              <span className="text-[#FF3D59] font-semibold">FINAL ROUND · NO SECOND CHANCES</span>
            ) : (
              <span>ROUND {String(match.currentRound).padStart(2, '0')} · {chapter.subtitle}</span>
            )}
          </div>

          {match.status === 'active' ? (
            <div className="flex items-center gap-5">
              <span className="font-display font-tabular text-2xl font-bold text-[#DCE1E8]">
                {myScore}
              </span>
              <div
                className={`px-6 py-2 rounded-full border transition-colors duration-500 ${
                  pressure.phase === 'critical'
                    ? 'border-[#FF3D59]/70 bg-[#FF3D59]/10'
                    : pressure.phase === 'focused'
                    ? 'border-[#D6B46A]/55 bg-[#D6B46A]/8'
                    : 'border-[#DCE1E8]/20 bg-[#141820]/70'
                }`}
              >
                <div
                  data-testid="round-timer"
                  className="font-display font-tabular text-4xl sm:text-5xl font-bold tracking-tight text-[#DCE1E8]"
                >
                  {formatRoundTimer(elapsedMs)}
                </div>
              </div>
              <span className="font-display font-tabular text-2xl font-bold text-[#8E97A6]">
                {oppScore}
              </span>
            </div>
          ) : (
            <div className="font-display font-tabular text-2xl sm:text-3xl font-bold text-[#DCE1E8]">
              {myScore} — {oppScore}
            </div>
          )}

          {match.status === 'active' && (
            <div className="text-[10px] tracking-[0.22em] uppercase text-[#8E97A6]">
              Pressure Field ·{' '}
              <span className={pressure.phase === 'critical' ? 'text-[#FF3D59]' : 'text-[#D6B46A]'}>
                {pressure.label}
              </span>
            </div>
          )}
        </div>

        {/* Symmetrical Two-Window Video Arena */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          {/* Player 1 / Your Window */}
          <div className="space-y-3">
            <div className="relative">
              <CameraFeed
                variant="arena"
                detectionEnabled={match.status === 'active'}
                resetSignal={match.currentRound}
                cosmeticEffect={settings.selectedCosmetic}
                activeBreakFlash={activeBreak}
                onMetrics={onMetrics}
                onLossTriggered={handleLossTriggered}
              />

              {match.status === 'countdown' && (cameraState === 'granted' || isVirtual) && (
                <div className="pointer-events-none absolute inset-0 bg-[#090B10]/55 flex flex-col items-center justify-center p-4 text-center">
                  {!latestMetrics.faceCentered || (!match.isPractice && !myReady) ? (
                    <div className="space-y-1">
                      <p className="font-display text-2xl font-bold text-[#DCE1E8]">
                        CENTER YOUR FACE
                      </p>
                      <p className="text-xs text-[#8E97A6]">
                        Countdown resumes once eyes are aligned
                      </p>
                    </div>
                  ) : !match.isPractice && !oppReady ? (
                    <div className="space-y-1">
                      <p className="font-display text-xl font-semibold text-[#DCE1E8]">
                        READY
                      </p>
                      <p className="text-xs text-[#8E97A6]">
                        Waiting for {oppName} to align...
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-[11px] uppercase tracking-[0.24em] text-[#D6B46A]">
                        Prepare Yourself
                      </p>
                      <div
                        data-testid="countdown-number"
                        className="font-display font-tabular text-7xl font-bold text-[#DCE1E8]"
                      >
                        {countdownNum}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {match.status === 'round_over' && outcome && (
                <div
                  data-testid="round-result-banner"
                  className={`absolute inset-0 flex flex-col items-center justify-center p-6 text-center backdrop-blur-[2px] ${
                    didILoseRound ? 'bg-[#FF3D59]/18' : 'bg-[#090B10]/65'
                  }`}
                >
                  <p className="font-display text-2xl sm:text-3xl font-bold text-[#DCE1E8]">
                    {formatLossHeadline(outcome.reason, didILoseRound, isDraw).toUpperCase()}
                  </p>
                  <p className="text-xs text-[#D6B46A] tracking-wider uppercase mt-1">
                    {isDraw
                      ? 'Replaying Round'
                      : didILoseRound
                      ? `${oppName} wins Round ${outcome.roundNumber}`
                      : `You win Round ${outcome.roundNumber}`}
                  </p>
                </div>
              )}
            </div>

            {/* Compact Player Identity Panel */}
            <div className="panel-carbon rounded-lg px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <RankBadge tier={myRank.tier} size="sm" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#DCE1E8] truncate">{myName}</div>
                  <div className="text-[11px] text-[#8E97A6] font-tabular">
                    {myRank.tier} · {myElo} · Streak {myStreak}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0 space-y-1">
                {renderScorePips(myScore, true)}
                <div className="inline-flex items-center gap-1 text-[10px] text-[#8E97A6]">
                  <Wifi className="w-3 h-3 text-[#D6B46A]" />
                  <span>{isVirtual ? 'Virtual' : 'Live'}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Player 2 / Opponent Window */}
          <div className="space-y-3">
            <div
              className={`relative aspect-[4/3] w-full bg-[#141820] border rounded-lg overflow-hidden flex flex-col items-center justify-center p-6 text-center transition-all duration-200 ${
                rivalBreak
                  ? 'border-[#FF3D59] shadow-[0_0_36px_rgba(255,61,89,0.45)]'
                  : 'border-[#DCE1E8]/15'
              }`}
            >
              <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-[#DCE1E8]/35" />
              <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-[#DCE1E8]/35" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-2.5 w-3 h-3 border-b border-l border-[#DCE1E8]/35" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-2.5 w-3 h-3 border-b border-r border-[#DCE1E8]/35" />

              {/* Center Gaze Focal Reticle */}
              <div className="relative flex flex-col items-center justify-center space-y-4">
                <div
                  className={`w-36 h-36 sm:w-44 sm:h-44 rounded-full border flex items-center justify-center transition-colors duration-500 ${
                    rivalBreak
                      ? 'border-[#FF3D59] bg-[#FF3D59]/10'
                      : pressure.phase === 'critical'
                      ? 'border-[#FF3D59]/55 bg-[#090B10]/80'
                      : 'border-[#DCE1E8]/20 bg-[#090B10]/70'
                  }`}
                >
                  <div className="w-20 h-20 rounded-full border border-[#DCE1E8]/15 flex items-center justify-center">
                    <div
                      className={`w-3.5 h-3.5 rounded-full transition-colors duration-300 ${
                        rivalBreak ? 'bg-[#FF3D59]' : 'bg-[#D6B46A]'
                      }`}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <p data-testid="opponent-status-text" className="font-display text-lg font-semibold text-[#DCE1E8]">
                    {oppDisconnectGraceSec !== null
                      ? `Signal interrupted · ${oppDisconnectGraceSec}s`
                      : match.status === 'countdown'
                      ? oppReady || match.isPractice
                        ? 'Gaze Locked'
                        : 'Calibrating...'
                      : rivalBreak
                      ? 'Break Confirmed'
                      : match.status === 'active'
                      ? 'Holding Gaze'
                      : 'Round Complete'}
                  </p>
                  <p className="text-[11px] text-[#8E97A6]">
                    {match.isPractice
                      ? 'Simulated Endurance Rival · Hold gaze on the gold focal point'
                      : 'Keep eyes fixed on the center point · Privacy-locked opponent feed'}
                  </p>
                </div>
              </div>
            </div>

            {/* Compact Opponent Identity Panel */}
            <div className="panel-carbon rounded-lg px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <RankBadge tier={oppRank.tier} size="sm" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#DCE1E8] truncate">{oppName}</div>
                  <div className="text-[11px] text-[#8E97A6] font-tabular">
                    {oppRank.tier} · {oppElo}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0 space-y-1">
                {renderScorePips(oppScore, true)}
                <div className="inline-flex items-center gap-1 text-[10px] text-[#8E97A6]">
                  <Wifi className="w-3 h-3 text-[#DCE1E8]/70" />
                  <span>{oppDisconnectGraceSec !== null ? 'Reconnecting' : 'Connected'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Optional Minimal Landmark Telemetry Strip */}
      <footer className="relative z-20 max-w-6xl w-full mx-auto flex items-center justify-between pt-2 text-[11px] text-[#646D7C]">
        <span>{match.isPractice ? 'Practice Arena (Unranked)' : 'Ranked Best-of-3 Engagement'}</span>
        {showTelemetry && (
          <div className="font-tabular text-[#8E97A6] flex items-center gap-4">
            <span>EAR {latestMetrics.ear.toFixed(2)}</span>
            <span>Smile {latestMetrics.smileScore.toFixed(2)}</span>
            <span>Yaw {Math.round(latestMetrics.headYawDeg)}°</span>
          </div>
        )}
      </footer>
    </div>
  );
}
