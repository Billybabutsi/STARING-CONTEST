import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraProvider } from './camera/CameraProvider';
import { DuelArena } from './components/DuelArena';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingScreen } from './components/LandingScreen';
import { OnboardingSequence } from './components/OnboardingSequence';
import { ResultsScreen } from './components/ResultsScreen';
import { SettingsModal } from './components/SettingsModal';
import {
  computeRivalries,
  ROUND_RESULT_DISPLAY_MS,
} from './game/rules';
import {
  ensureSignedInUser,
  signInWithGoogleFallback,
  switchToFreshRivalIdentity,
} from './services/firebase';
import {
  ensureUserProfile,
  findOrJoinQueue,
  loadMatchHistory,
  updatePlayerHandle,
} from './services/matchmaking';
import {
  createRematchIfReady,
  forfeitOrClaimDisconnect,
  recordCompletedMatchStats,
  requestRematch,
  subscribeToMatch,
} from './services/matchSync';
import type {
  ArenaSettings,
  CosmeticEffectId,
  FaceDetectionMetrics,
  GameScreenState,
  LobbyTab,
  LossReason,
  MatchDoc,
  MatchHistoryEntry,
  UserProfile,
} from './types/game';
import { soundEngine } from './utils/sound';

const ONBOARDING_STORAGE_KEY = 'stare_duel_onboarded_v2';
const SETTINGS_STORAGE_KEY = 'stare_duel_settings_v2';

const DEFAULT_SETTINGS: ArenaSettings = {
  masterVolume: 0.8,
  effectsVolume: 0.85,
  tensionVolume: 0.6,
  muted: false,
  reducedIntensity: false,
  selectedCosmetic: 'the_stare',
};

const INITIAL_METRICS: FaceDetectionMetrics = {
  faceDetected: false,
  faceCentered: false,
  ear: 0,
  leftEar: 0,
  rightEar: 0,
  smileScore: 0,
  mar: 0,
  headYawDeg: 0,
  blinkHeldMs: 0,
  smileHeldMs: 0,
  lookAwayHeldMs: 0,
  activeLoss: null,
  lastDetectedEvent: null,
};

function loadInitialSettings(): ArenaSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ArenaSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function StareDuelApp() {
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [anonymousAuthBlocked, setAnonymousAuthBlocked] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isRivalTab, setIsRivalTab] = useState<boolean>(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [history, setHistory] = useState<MatchHistoryEntry[]>([]);

  const [onboardingDone, setOnboardingDone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('skipIntro') === '1' || params.get('challenge')) {
      return true;
    }
    try {
      return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<LobbyTab>('arena');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [settings, setSettings] = useState<ArenaSettings>(loadInitialSettings);
  const [faceMeshReady, setFaceMeshReady] = useState<boolean>(false);

  const [incomingChallenge, setIncomingChallenge] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('challenge');
  });

  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchElapsedSec, setSearchElapsedSec] = useState<number>(0);
  const [queueError, setQueueError] = useState<string | null>(null);

  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [activeMatch, setActiveMatch] = useState<MatchDoc | null>(null);
  const [practiceMatch, setPracticeMatch] = useState<MatchDoc | null>(null);
  const [lastEloDelta, setLastEloDelta] = useState<number | null>(null);

  const [latestMetrics, setLatestMetrics] = useState<FaceDetectionMetrics>(INITIAL_METRICS);

  const cancelQueueRef = useRef<(() => Promise<void>) | null>(null);
  const statsRecordedForMatchRef = useRef<string | null>(null);
  const matchUnsubRef = useRef<(() => void) | null>(null);

  const displayedMatch = practiceMatch ?? activeMatch;
  const effectiveUid = profile?.uid ?? 'practice-guest';

  // Sync sound engine configuration & persistence
  useEffect(() => {
    soundEngine.configure(settings);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage failure
    }
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<ArenaSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Sync body[data-state]
  const screenState: GameScreenState = (() => {
    if (displayedMatch) {
      if (displayedMatch.status === 'completed') return 'gameover';
      if (displayedMatch.status === 'round_over') return 'round_over';
      if (displayedMatch.status === 'active') return 'playing';
      return 'countdown';
    }
    if (!onboardingDone) return 'onboarding';
    if (isSearching) return 'queuing';
    return 'title';
  })();

  useEffect(() => {
    document.body.dataset.state = screenState;
  }, [screenState]);

  const completeOnboarding = useCallback(() => {
    setOnboardingDone(true);
    try {
      window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const hydrateUser = useCallback(async (uid: string, displayName?: string | null) => {
    const loadedProfile = await ensureUserProfile(uid, displayName);
    setProfile(loadedProfile);
    const loadedHistory = await loadMatchHistory(uid);
    setHistory(loadedHistory);
  }, []);

  // Bootstrap Auth + Profile silently
  useEffect(() => {
    let active = true;
    const boot = async () => {
      setAuthLoading(true);
      try {
        const res = await ensureSignedInUser();
        if (!active) return;
        setIsRivalTab(res.isRivalTab);
        setAnonymousAuthBlocked(res.anonymousAuthBlocked);
        setAuthError(res.errorMessage);
        if (res.user) {
          await hydrateUser(res.user.uid, res.user.displayName);
        }
      } catch (err) {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'Session initialization failed.');
      } finally {
        if (active) setAuthLoading(false);
      }
    };
    void boot();
    return () => {
      active = false;
    };
  }, [hydrateUser]);

  // Queue elapsed timer
  useEffect(() => {
    if (!isSearching) {
      setSearchElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setSearchElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSearching]);

  // Subscribe to live Firestore match document
  useEffect(() => {
    if (matchUnsubRef.current) {
      matchUnsubRef.current();
      matchUnsubRef.current = null;
    }

    if (!activeMatchId) {
      setActiveMatch(null);
      return;
    }

    matchUnsubRef.current = subscribeToMatch(
      activeMatchId,
      (updatedMatch) => {
        setActiveMatch(updatedMatch);
      },
      (err) => {
        setQueueError(err.message);
      }
    );

    return () => {
      if (matchUnsubRef.current) {
        matchUnsubRef.current();
        matchUnsubRef.current = null;
      }
    };
  }, [activeMatchId]);

  // Record ELO + History once when ranked match completes
  useEffect(() => {
    if (!activeMatch || activeMatch.isPractice || !profile) return;
    if (activeMatch.status !== 'completed') return;
    if (statsRecordedForMatchRef.current === activeMatch.id) return;

    statsRecordedForMatchRef.current = activeMatch.id;

    if (activeMatch.winnerId === profile.uid) {
      soundEngine.playMatchVictory();
    }

    void (async () => {
      const result = await recordCompletedMatchStats(profile.uid, activeMatch);
      if (result) {
        setProfile(result.updatedProfile);
        setLastEloDelta(result.eloDelta);
        const updatedHistory = await loadMatchHistory(profile.uid);
        setHistory(updatedHistory);
      }
    })();
  }, [activeMatch, profile]);

  // Handle Ranked Rematch linking
  useEffect(() => {
    if (!activeMatch || activeMatch.isPractice || !profile) return;
    if (activeMatch.status !== 'completed') return;

    if (activeMatch.rematchMatchId) {
      setLastEloDelta(null);
      setActiveMatchId(activeMatch.rematchMatchId);
      return;
    }

    if (
      activeMatch.p1Rematch &&
      activeMatch.p2Rematch &&
      activeMatch.player1Id === profile.uid
    ) {
      void createRematchIfReady(activeMatch);
    }
  }, [activeMatch, profile]);

  // Practice Arena simulated state progression (countdown -> active -> round_over -> next round / complete)
  useEffect(() => {
    if (!practiceMatch) return;

    if (practiceMatch.status === 'countdown') {
      if (!latestMetrics.faceCentered) return;
      // Wait past Round 1 versus intro (~2.1s) + 3s countdown
      const delayMs = practiceMatch.currentRound === 1 ? 5200 : 3100;
      const timer = window.setTimeout(() => {
        setPracticeMatch((prev) => {
          if (!prev || prev.status !== 'countdown') return prev;
          return {
            ...prev,
            status: 'active',
            roundStartedAtMs: Date.now(),
          };
        });
      }, delayMs);
      return () => window.clearTimeout(timer);
    }

    if (practiceMatch.status === 'active') {
      // Simulated sparring rival blinks after ~14-18s if player holds steady
      const botEnduranceMs = 15_000 + practiceMatch.currentRound * 2500;
      const timer = window.setTimeout(() => {
        setPracticeMatch((prev) => {
          if (!prev || prev.status !== 'active') return prev;
          const nextP1Score = prev.p1Score + 1;
          const matchWon = nextP1Score >= 2;
          return {
            ...prev,
            status: matchWon ? 'completed' : 'round_over',
            p1Score: nextP1Score,
            p2Loss: { reason: 'blink', clientTs: Date.now() },
            winnerId: matchWon ? prev.player1Id : '',
            lastRoundOutcome: {
              roundNumber: prev.currentRound,
              winnerId: prev.player1Id,
              loserId: prev.player2Id,
              reason: 'blink',
              resolvedAtMs: Date.now(),
            },
          };
        });
      }, botEnduranceMs);
      return () => window.clearTimeout(timer);
    }

    if (practiceMatch.status === 'round_over') {
      const timer = window.setTimeout(() => {
        setPracticeMatch((prev) => {
          if (!prev || prev.status !== 'round_over') return prev;
          return {
            ...prev,
            status: 'countdown',
            currentRound: prev.currentRound + 1,
            p1Loss: null,
            p2Loss: null,
            roundStartedAtMs: 0,
          };
        });
      }, ROUND_RESULT_DISPLAY_MS);
      return () => window.clearTimeout(timer);
    }

    if (practiceMatch.status === 'completed' && practiceMatch.winnerId === effectiveUid) {
      soundEngine.playMatchVictory();
    }
  }, [practiceMatch, latestMetrics.faceCentered, effectiveUid]);

  // Clean up queue or forfeit match on tab close
  useEffect(() => {
    const handleUnload = () => {
      if (cancelQueueRef.current) {
        void cancelQueueRef.current();
      }
      if (activeMatch && !activeMatch.isPractice && profile && activeMatch.status !== 'completed') {
        const oppUid =
          activeMatch.player1Id === profile.uid
            ? activeMatch.player2Id
            : activeMatch.player1Id;
        void forfeitOrClaimDisconnect(activeMatch.id, profile.uid, oppUid);
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [activeMatch, profile]);

  const handleFindMatch = useCallback(async () => {
    if (!profile || isSearching) return;
    setQueueError(null);
    setLastEloDelta(null);
    setIsSearching(true);

    try {
      const cancelFn = await findOrJoinQueue(
        profile,
        (matchId) => {
          soundEngine.playMatchFound();
          setIsSearching(false);
          cancelQueueRef.current = null;
          setActiveMatchId(matchId);
        },
        (err) => {
          setQueueError('Unable to reach matchmaking right now. Please try again.');
          console.error(err);
          setIsSearching(false);
        }
      );
      cancelQueueRef.current = cancelFn;
    } catch (err) {
      console.error(err);
      setQueueError('Matchmaking encountered an interruption. Please try again.');
      setIsSearching(false);
    }
  }, [profile, isSearching]);

  const startPracticeMatch = useCallback(() => {
    completeOnboarding();
    const myName = profile?.displayName ?? 'Challenger';
    const myElo = profile?.elo ?? 1000;
    const now = Date.now();
    setPracticeMatch({
      id: `practice-${now}`,
      player1Id: effectiveUid,
      player2Id: 'sparring-sentinel',
      player1Name: myName,
      player2Name: 'Obsidian Sentinel',
      player1Elo: myElo,
      player2Elo: 1200,
      status: 'countdown',
      currentRound: 1,
      p1Score: 0,
      p2Score: 0,
      p1Ready: true,
      p2Ready: true,
      roundStartedAtMs: 0,
      p1Loss: null,
      p2Loss: null,
      lastRoundOutcome: null,
      winnerId: '',
      forfeitBy: '',
      p1Rematch: false,
      p2Rematch: false,
      rematchMatchId: '',
      isPractice: true,
    });
  }, [completeOnboarding, profile, effectiveUid]);

  const handlePracticeLoss = useCallback((reason: LossReason, clientTs: number) => {
    setPracticeMatch((prev) => {
      if (!prev || prev.status !== 'active') return prev;
      const nextP2Score = prev.p2Score + 1;
      const matchLost = nextP2Score >= 2;
      return {
        ...prev,
        status: matchLost ? 'completed' : 'round_over',
        p2Score: nextP2Score,
        p1Loss: { reason, clientTs },
        winnerId: matchLost ? prev.player2Id : '',
        lastRoundOutcome: {
          roundNumber: prev.currentRound,
          winnerId: prev.player2Id,
          loserId: prev.player1Id,
          reason,
          resolvedAtMs: Date.now(),
        },
      };
    });
  }, []);

  // Support ?autostart=1 query param
  const autostartTriggeredRef = useRef(false);
  useEffect(() => {
    if (autostartTriggeredRef.current) return;
    if (!profile || authLoading || isSearching || activeMatchId || practiceMatch) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      autostartTriggeredRef.current = true;
      void handleFindMatch();
    }
  }, [profile, authLoading, isSearching, activeMatchId, practiceMatch, handleFindMatch]);

  const handleCancelMatch = useCallback(async () => {
    if (cancelQueueRef.current) {
      await cancelQueueRef.current();
      cancelQueueRef.current = null;
    }
    setIsSearching(false);
  }, []);

  const handleUpdateHandle = useCallback(
    async (newName: string) => {
      if (!profile) return;
      const saved = await updatePlayerHandle(profile.uid, newName);
      setProfile((prev) => (prev ? { ...prev, displayName: saved } : prev));
    },
    [profile]
  );

  const handleGoogleSignIn = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const user = await signInWithGoogleFallback();
      setAnonymousAuthBlocked(false);
      await hydrateUser(user.uid, user.displayName);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setAuthLoading(false);
    }
  }, [hydrateUser]);

  const handleSwitchGuest = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const user = await switchToFreshRivalIdentity();
      setIsRivalTab(true);
      await hydrateUser(user.uid, null);
    } catch {
      setAuthError('New guest sessions require guest sign-in or Google sign-in.');
    } finally {
      setAuthLoading(false);
    }
  }, [hydrateUser]);

  const handleLeaveActiveMatch = useCallback(async () => {
    if (practiceMatch) {
      setPracticeMatch(null);
      return;
    }
    if (!activeMatch || !profile) {
      setActiveMatchId(null);
      return;
    }
    if (activeMatch.status !== 'completed') {
      const oppUid =
        activeMatch.player1Id === profile.uid
          ? activeMatch.player2Id
          : activeMatch.player1Id;
      await forfeitOrClaimDisconnect(activeMatch.id, profile.uid, oppUid);
    }
    setActiveMatchId(null);
    setActiveMatch(null);
  }, [practiceMatch, activeMatch, profile]);

  const handleToggleMute = () => {
    updateSettings({ muted: !settings.muted });
  };

  const rivalries = computeRivalries(history);
  const currentOppName = displayedMatch
    ? displayedMatch.player1Id === effectiveUid
      ? displayedMatch.player2Name
      : displayedMatch.player1Name
    : null;
  const activeRivalry = currentOppName
    ? rivalries.find((r) => r.opponentName === currentOppName) ?? null
    : null;

  if (displayedMatch) {
    if (displayedMatch.status === 'completed') {
      return (
        <ResultsScreen
          match={displayedMatch}
          profile={profile}
          history={history}
          rivalry={activeRivalry}
          myUid={effectiveUid}
          eloDelta={lastEloDelta}
          onRematch={async () => {
            if (displayedMatch.isPractice) {
              startPracticeMatch();
            } else if (profile) {
              await requestRematch(displayedMatch.id, displayedMatch.player1Id === profile.uid);
            }
          }}
          onFindNewMatch={() => {
            setPracticeMatch(null);
            setActiveMatchId(null);
            setActiveMatch(null);
            if (profile) {
              void handleFindMatch();
            }
          }}
          onReturnToLobby={() => {
            setPracticeMatch(null);
            setActiveMatchId(null);
            setActiveMatch(null);
          }}
        />
      );
    }

    return (
      <DuelArena
        match={displayedMatch}
        myUid={effectiveUid}
        myStreak={profile?.streak ?? 0}
        rivalry={activeRivalry}
        settings={settings}
        onToggleMute={handleToggleMute}
        onLeaveMatch={handleLeaveActiveMatch}
        onMetrics={setLatestMetrics}
        onPracticeLoss={displayedMatch.isPractice ? handlePracticeLoss : undefined}
        latestMetrics={latestMetrics}
      />
    );
  }

  if (!onboardingDone) {
    return (
      <OnboardingSequence
        profile={profile}
        authLoading={authLoading}
        anonymousAuthBlocked={anonymousAuthBlocked}
        authError={authError}
        latestMetrics={latestMetrics}
        onMetrics={setLatestMetrics}
        onGoogleSignIn={handleGoogleSignIn}
        onUpdateHandle={handleUpdateHandle}
        onEnterPractice={startPracticeMatch}
        onComplete={completeOnboarding}
      />
    );
  }

  return (
    <>
      <LandingScreen
        profile={profile}
        history={history}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isSearching={isSearching}
        searchElapsedSec={searchElapsedSec}
        isRivalTab={isRivalTab}
        authLoading={authLoading}
        anonymousAuthBlocked={anonymousAuthBlocked}
        authError={authError}
        queueError={queueError}
        settings={settings}
        incomingChallenge={incomingChallenge}
        onDismissChallenge={() => setIncomingChallenge(null)}
        onAcceptChallenge={() => {
          setIncomingChallenge(null);
          if (profile) {
            void handleFindMatch();
          } else {
            startPracticeMatch();
          }
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onFindMatch={() => void handleFindMatch()}
        onCancelMatch={() => void handleCancelMatch()}
        onStartPractice={startPracticeMatch}
        onUpdateHandle={handleUpdateHandle}
        onGoogleSignIn={handleGoogleSignIn}
        onSwitchGuestIdentity={handleSwitchGuest}
        onSelectCosmetic={(id: CosmeticEffectId) => updateSettings({ selectedCosmetic: id })}
        onMetrics={setLatestMetrics}
        onMeshReadyChange={setFaceMeshReady}
        latestMetrics={latestMetrics}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        profile={profile}
        faceMeshReady={faceMeshReady}
        onRerunOnboarding={() => setOnboardingDone(false)}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CameraProvider>
        <StareDuelApp />
      </CameraProvider>
    </ErrorBoundary>
  );
}
