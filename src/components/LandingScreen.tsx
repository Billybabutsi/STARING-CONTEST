import { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Edit3,
  History,
  LogIn,
  Settings,
  Swords,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  computeAchievements,
  computeRivalries,
  COSMETIC_EFFECTS,
  getHighestRankReached,
  getRankForElo,
  getUnlockedCosmetics,
  getWinPercentage,
  RANK_LADDER,
} from '../game/rules';
import type {
  ArenaSettings,
  CosmeticEffectId,
  FaceDetectionMetrics,
  LobbyTab,
  MatchHistoryEntry,
  UserProfile,
} from '../types/game';
import { soundEngine } from '../utils/sound';
import { CameraFeed } from './CameraFeed';
import { RankBadge } from './RankBadge';

interface LandingScreenProps {
  profile: UserProfile | null;
  history: MatchHistoryEntry[];
  activeTab: LobbyTab;
  onSelectTab: (tab: LobbyTab) => void;
  isSearching: boolean;
  searchElapsedSec: number;
  isRivalTab: boolean;
  authLoading: boolean;
  anonymousAuthBlocked: boolean;
  authError: string | null;
  queueError: string | null;
  settings: ArenaSettings;
  incomingChallenge: string | null;
  onDismissChallenge: () => void;
  onAcceptChallenge: () => void;
  onOpenSettings: () => void;
  onFindMatch: () => void;
  onCancelMatch: () => void;
  onStartPractice: () => void;
  onUpdateHandle: (name: string) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onSwitchGuestIdentity: () => Promise<void>;
  onSelectCosmetic: (id: CosmeticEffectId) => void;
  onMetrics: (metrics: FaceDetectionMetrics) => void;
  onMeshReadyChange: (ready: boolean) => void;
  latestMetrics: FaceDetectionMetrics;
}

export function LandingScreen({
  profile,
  history,
  activeTab,
  onSelectTab,
  isSearching,
  searchElapsedSec,
  isRivalTab,
  authLoading,
  anonymousAuthBlocked,
  authError,
  queueError,
  settings,
  incomingChallenge,
  onDismissChallenge,
  onAcceptChallenge,
  onOpenSettings,
  onFindMatch,
  onCancelMatch,
  onStartPractice,
  onUpdateHandle,
  onGoogleSignIn,
  onSwitchGuestIdentity,
  onSelectCosmetic,
  onMetrics,
  onMeshReadyChange,
  latestMetrics,
}: LandingScreenProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);

  useEffect(() => {
    if (profile?.displayName) {
      setNameInput(profile.displayName);
    }
  }, [profile?.displayName]);

  useEffect(() => {
    if (profile) {
      setAuthModalOpen(false);
    }
  }, [profile]);

  const rankInfo = getRankForElo(profile?.elo ?? 1000);
  const highestRank = profile ? getHighestRankReached(profile, history) : rankInfo;
  const winPct = profile ? getWinPercentage(profile) : 0;
  const matchesPlayed = profile ? profile.wins + profile.losses + profile.draws : 0;
  const achievements = computeAchievements(profile, history);
  const rivalries = computeRivalries(history);
  const unlockedCosmetics = getUnlockedCosmetics(profile);

  const playerInitial = (profile?.displayName ?? 'P').slice(0, 1).toUpperCase();

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim() || savingName) return;
    setSavingName(true);
    try {
      await onUpdateHandle(nameInput);
      setEditingName(false);
    } finally {
      setSavingName(false);
    }
  };

  const handlePrimaryPlay = () => {
    if (authLoading) return;
    soundEngine.playSearchStart();
    if (!profile) {
      setAuthModalOpen(true);
      return;
    }
    onFindMatch();
  };

  const handleCopyChallenge = async () => {
    const handle = encodeURIComponent(profile?.displayName ?? 'Challenger');
    const url = `${window.location.origin}/?challenge=${handle}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedChallenge(true);
      soundEngine.playMenuSelect();
      window.setTimeout(() => setCopiedChallenge(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const navTabs: Array<{ id: LobbyTab; label: string }> = [
    { id: 'arena', label: 'Arena' },
    { id: 'rankings', label: 'Rankings' },
    { id: 'history', label: 'Match History' },
    { id: 'friends', label: 'Friends' },
  ];

  return (
    <div
      className={`min-h-screen bg-obsidian-arena text-[#DCE1E8] flex flex-col relative transition-colors duration-300 ${
        isSearching ? 'bg-[#06070B]' : ''
      }`}
    >
      <div className="bg-obsidian-grain pointer-events-none fixed inset-0" aria-hidden="true" />

      {/* Minimal 3-Zone Obsidian Top Navigation */}
      <header className="relative z-30 border-b border-[#DCE1E8]/10 bg-[#090B10]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Mark */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playMenuSelect();
              onSelectTab('arena');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B46A] rounded"
          >
            <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <circle cx="14" cy="14" r="12" stroke="#DCE1E8" strokeOpacity="0.35" strokeWidth="1.2" />
              <path
                d="M5 14C7.8 9.6 10.8 7.8 14 7.8C17.2 7.8 20.2 9.6 23 14C20.2 18.4 17.2 20.2 14 20.2C10.8 20.2 7.8 18.4 5 14Z"
                stroke="#DCE1E8"
                strokeWidth="1.4"
              />
              <circle cx="14" cy="14" r="3" fill="#FF3D59" />
            </svg>
            <span className="font-display text-base sm:text-lg font-semibold tracking-[0.18em] text-[#DCE1E8]">
              STARE DUEL
            </span>
          </button>

          {/* Zone 2: Central Menu */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary arena navigation">
            {navTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playMenuSelect();
                    onSelectTab(tab.id);
                  }}
                  className={`relative py-5 text-xs font-medium tracking-wider uppercase transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#DCE1E8]'
                      : 'text-[#8E97A6] hover:text-[#DCE1E8]'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#D6B46A]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Player Identity + Settings */}
          <div className="flex items-center gap-3 shrink-0">
            {profile ? (
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#141820] border border-[#DCE1E8]/20 flex items-center justify-center text-xs font-semibold text-[#D6B46A] shrink-0">
                  {playerInitial}
                </div>
                {!editingName ? (
                  <div className="hidden sm:flex items-center gap-1.5">
                    <span className="text-xs font-medium text-[#DCE1E8] max-w-[120px] truncate">
                      {profile.displayName}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingName(true)}
                      aria-label="Edit player handle"
                      className="p-1 text-[#8E97A6] hover:text-[#DCE1E8] transition-colors"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    {isRivalTab && (
                      <span className="text-[10px] text-[#D6B46A] uppercase tracking-wider">· Rival</span>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleSaveName} className="flex items-center gap-1">
                    <input
                      type="text"
                      maxLength={32}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      className="bg-[#141820] border border-[#DCE1E8]/25 rounded px-2 py-1 text-xs text-[#DCE1E8] w-28 focus:outline-none focus:border-[#D6B46A]"
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={savingName}
                      aria-label="Save handle"
                      className="p-1 text-[#D6B46A] hover:text-white"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      aria-label="Cancel handle edit"
                      className="p-1 text-[#8E97A6] hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}
                <RankBadge tier={rankInfo.tier} size="xs" />
              </div>
            ) : (
              !authLoading && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playMenuSelect();
                    setAuthModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-[#DCE1E8]/20 hover:border-[#D6B46A] text-xs font-medium text-[#DCE1E8] transition-colors whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#D6B46A]" />
                  Sign In
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => {
                soundEngine.playMenuSelect();
                onOpenSettings();
              }}
              aria-label="Arena settings and diagnostics"
              className="p-2 rounded-md border border-[#DCE1E8]/12 hover:border-[#DCE1E8]/35 text-[#8E97A6] hover:text-[#DCE1E8] transition-colors shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Sub-Navigation */}
        <nav
          className="md:hidden flex items-center justify-around border-t border-[#DCE1E8]/8 px-2"
          aria-label="Mobile arena navigation"
        >
          {navTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  soundEngine.playMenuSelect();
                  onSelectTab(tab.id);
                }}
                className={`py-3 px-2 text-[11px] font-medium tracking-wider uppercase whitespace-nowrap ${
                  active
                    ? 'text-[#D6B46A] border-b-2 border-[#D6B46A]'
                    : 'text-[#8E97A6]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Incoming Private Challenge Invitation */}
      {incomingChallenge && (
        <div className="relative z-20 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5">
          <div className="panel-carbon rounded-lg p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-[#D6B46A]/45">
            <div className="space-y-1">
              <p className="text-[11px] tracking-[0.2em] uppercase text-[#D6B46A]">
                Direct Invitation
              </p>
              <p className="font-display text-xl font-bold text-[#DCE1E8]">
                YOUR FRIEND {incomingChallenge.toUpperCase()} HAS CHALLENGED YOU. ACCEPT THE DUEL?
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onAcceptChallenge}
                className="btn-arena-primary px-5 py-2.5 rounded-md text-xs font-semibold uppercase tracking-wider text-[#DCE1E8]"
              >
                Accept Duel
              </button>
              <button
                type="button"
                onClick={onDismissChallenge}
                className="px-3.5 py-2.5 rounded-md border border-[#DCE1E8]/15 text-xs text-[#8E97A6] hover:text-[#DCE1E8]"
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {activeTab === 'arena' && (
          <div className="space-y-10 animate-stage-enter">
            {/* Hero Welcome */}
            <section className="text-center max-w-3xl mx-auto space-y-3">
              <p className="text-xs tracking-[0.28em] uppercase text-[#D6B46A]">
                Season I · Obsidian Arena
              </p>
              <h1
                className="font-display text-4xl sm:text-6xl font-bold tracking-tight text-[#DCE1E8] leading-[1.06]"
                style={{ textWrap: 'balance' }}
              >
                WELCOME BACK,{' '}
                <span className="text-white">
                  {(profile?.displayName ?? 'PLAYER').toUpperCase()}.
                </span>{' '}
                <span className="block text-[#8E97A6] font-semibold mt-1">
                  YOUR NEXT RIVAL AWAITS.
                </span>
              </h1>
            </section>

            {/* Competitive Profile Panel + Primary Play Action */}
            <section className="max-w-4xl mx-auto panel-carbon rounded-lg p-6 sm:p-8 space-y-7">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-5">
                  <RankBadge tier={rankInfo.tier} size="lg" elevated />
                  <div className="space-y-1">
                    <div className="text-[11px] tracking-[0.2em] uppercase text-[#8E97A6]">
                      Competitive Standing
                    </div>
                    <div className="font-display text-3xl font-bold text-[#DCE1E8] tracking-tight">
                      {rankInfo.tier}
                    </div>
                    <div className="text-xs text-[#D6B46A] tracking-wide">
                      {rankInfo.title}
                    </div>
                  </div>
                </div>

                {/* 4 Clean Tabular Statistics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 border-t md:border-t-0 pt-5 md:pt-0 border-[#DCE1E8]/10">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#8E97A6]">Rating</div>
                    <div className="font-display font-tabular text-2xl font-bold text-[#DCE1E8] mt-0.5">
                      {profile?.elo ?? 1000}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#8E97A6]">Win Rate</div>
                    <div className="font-display font-tabular text-2xl font-bold text-[#DCE1E8] mt-0.5">
                      {winPct}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#8E97A6]">Win Streak</div>
                    <div
                      className={`font-display font-tabular text-2xl font-bold mt-0.5 ${
                        (profile?.streak ?? 0) >= 3 ? 'text-[#D6B46A]' : 'text-[#DCE1E8]'
                      }`}
                    >
                      {profile?.streak ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-[#8E97A6]">Matches</div>
                    <div className="font-display font-tabular text-2xl font-bold text-[#DCE1E8] mt-0.5">
                      {matchesPlayed}
                    </div>
                  </div>
                </div>
              </div>

              {/* Exact Rank Progression */}
              <div className="space-y-2 border-t border-[#DCE1E8]/8 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-tabular">
                  <span className="text-[#8E97A6]">
                    Peak Rank: <strong className="text-[#DCE1E8] font-medium">{highestRank.tier} · {highestRank.title}</strong>
                  </span>
                  <span className="text-[#DCE1E8]">
                    {rankInfo.nextTier && rankInfo.nextTierElo !== null
                      ? `${Math.max(0, rankInfo.nextTierElo - (profile?.elo ?? 1000))} pts to ${rankInfo.nextTier} — ${rankInfo.nextTierTitle}`
                      : 'Apex Division Achieved'}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#090B10] rounded-full overflow-hidden border border-[#DCE1E8]/10">
                  <div
                    className="h-full bg-gradient-to-r from-[#DCE1E8]/70 to-[#D6B46A] transition-[width] duration-300"
                    style={{ width: `${rankInfo.progressPct}%` }}
                  />
                </div>
              </div>

              {/* Primary FIND YOUR RIVAL Button */}
              <div className="space-y-3 pt-1">
                {!isSearching ? (
                  <button
                    type="button"
                    data-start="true"
                    disabled={authLoading}
                    onClick={handlePrimaryPlay}
                    className="btn-arena-primary w-full py-4 px-8 rounded-md flex items-center justify-center gap-3 text-sm sm:text-base font-display font-semibold tracking-[0.2em] uppercase text-[#DCE1E8] disabled:opacity-50"
                  >
                    <Swords className="w-4 h-4 text-[#FF3D59]" />
                    {authLoading ? 'Preparing Arena...' : 'Find Your Rival'}
                  </button>
                ) : (
                  <div className="bg-[#090B10] border border-[#DCE1E8]/20 rounded-md p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <svg
                        width="32"
                        height="32"
                        viewBox="0 0 36 36"
                        fill="none"
                        className="animate-arena-spin shrink-0"
                        aria-hidden="true"
                      >
                        <circle cx="18" cy="18" r="15" stroke="#DCE1E8" strokeOpacity="0.25" strokeWidth="1" strokeDasharray="4 4" />
                        <circle cx="18" cy="18" r="9" stroke="#D6B46A" strokeOpacity="0.8" strokeWidth="1.2" strokeDasharray="10 6" />
                        <circle cx="18" cy="18" r="2.5" fill="#FF3D59" />
                      </svg>
                      <div>
                        <div className="font-display text-sm sm:text-base font-semibold tracking-[0.16em] uppercase text-[#DCE1E8]">
                          Searching for an Opponent
                        </div>
                        <div className="text-xs text-[#8E97A6] font-tabular">
                          Queue elapsed: {searchElapsedSec}s · Matching nearest competitive rating
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playMenuSelect();
                        onCancelMatch();
                      }}
                      className="px-4 py-2 rounded-md border border-[#DCE1E8]/20 hover:border-[#FF3D59] text-xs font-medium uppercase tracking-wider text-[#DCE1E8] hover:text-[#FF3D59] transition-colors whitespace-nowrap"
                    >
                      Cancel Search
                    </button>
                  </div>
                )}

                {queueError && (
                  <p className="text-xs text-[#FF3D59] text-center">{queueError}</p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-[#8E97A6]">
                  <span>Best of 3 Rounds · Blink &gt;150ms, Smile &gt;300ms, or Look Away &gt;500ms breaks gaze</span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playMenuSelect();
                      onStartPractice();
                    }}
                    className="text-[#D6B46A] hover:underline underline-offset-4 font-medium whitespace-nowrap"
                  >
                    Enter Practice Arena →
                  </button>
                </div>
              </div>
            </section>

            {/* Camera Readiness + Rules Overview */}
            <section className="max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              <div className="md:col-span-6 panel-carbon rounded-lg p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold text-[#DCE1E8]">
                    Optical Calibration
                  </h2>
                  <span className="text-xs text-[#8E97A6] font-tabular">
                    EAR {latestMetrics.ear.toFixed(2)} · Yaw {Math.round(latestMetrics.headYawDeg)}°
                  </span>
                </div>
                <CameraFeed
                  variant="calibration"
                  detectionEnabled={false}
                  cosmeticEffect={settings.selectedCosmetic}
                  onMetrics={onMetrics}
                  onMeshReadyChange={onMeshReadyChange}
                />
              </div>

              <div className="md:col-span-6 panel-carbon rounded-lg p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-[#DCE1E8]/10 pb-3">
                  <h2 className="font-display text-lg font-semibold text-[#DCE1E8]">
                    Arena Protocol
                  </h2>
                  <span className="text-xs text-[#D6B46A] font-tabular">
                    +25 Win / -20 Loss
                  </span>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <div className="font-semibold text-[#DCE1E8]">01. The Opening Stare</div>
                    <p className="text-[#8E97A6] mt-1 leading-relaxed">
                      Center your face during the 3-second countdown. Once the arena activates, the timer measures every second you hold composure.
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-[#DCE1E8]">02. The Pressure Field</div>
                    <p className="text-[#8E97A6] mt-1 leading-relaxed">
                      As a round lengthens, lighting tightens and ambient tension builds. Rounds conclude at 90 seconds as a mutual draw for eye comfort.
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-[#DCE1E8]">03. Two Rounds Claim Victory</div>
                    <p className="text-[#8E97A6] mt-1 leading-relaxed">
                      First competitor to win two rounds takes the match. Simultaneous breaks within 200ms are replayed as a draw.
                    </p>
                  </div>
                </div>

                {profile && (
                  <div className="border-t border-[#DCE1E8]/10 pt-3 flex items-center justify-between text-xs text-[#8E97A6]">
                    <span>Testing on two browser tabs?</span>
                    <button
                      type="button"
                      onClick={() => void onSwitchGuestIdentity()}
                      className="inline-flex items-center gap-1.5 text-[#DCE1E8] hover:text-[#D6B46A] transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      New Guest Session
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'rankings' && (
          <div className="space-y-8 max-w-5xl mx-auto animate-stage-enter">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#DCE1E8]/10 pb-5">
              <div>
                <p className="text-[11px] tracking-[0.24em] uppercase text-[#D6B46A]">
                  Season I · The Opening Gaze
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#DCE1E8] mt-1">
                  Competitive Rank Ladder
                </h1>
              </div>
              <div className="text-xs text-[#8E97A6] font-tabular">
                Your Standing: <strong className="text-[#DCE1E8]">{rankInfo.tier}</strong> ({profile?.elo ?? 1000} Rating)
              </div>
            </div>

            {/* 7-Tier Rank Ladder */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {RANK_LADDER.map((entry) => {
                const isCurrent = rankInfo.tier === entry.tier;
                return (
                  <div
                    key={entry.tier}
                    className={`panel-carbon rounded-lg p-5 flex items-center gap-4 ${
                      isCurrent ? 'border-[#D6B46A] animate-light-sweep relative overflow-hidden' : ''
                    }`}
                  >
                    <RankBadge tier={entry.tier} size="md" elevated={isCurrent} />
                    <div>
                      <div className="font-display text-lg font-bold text-[#DCE1E8]">
                        {entry.tier}
                      </div>
                      <div className="text-xs text-[#D6B46A]">{entry.title}</div>
                      <div className="text-[11px] text-[#8E97A6] font-tabular mt-1">
                        {entry.minElo}+ Rating {isCurrent ? '· Current' : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Achievements Collection */}
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#D6B46A]" />
                <h2 className="font-display text-xl font-semibold text-[#DCE1E8]">
                  Achievements
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {achievements.map((ach) => (
                  <div
                    key={ach.id}
                    className={`panel-carbon rounded-lg p-5 space-y-1.5 ${
                      ach.unlocked ? 'border-[#D6B46A]/55' : 'opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-base font-semibold text-[#DCE1E8]">
                        {ach.title}
                      </span>
                      <span
                        className={`text-[10px] uppercase tracking-wider font-semibold ${
                          ach.unlocked ? 'text-[#D6B46A]' : 'text-[#646D7C]'
                        }`}
                      >
                        {ach.unlocked ? 'Earned' : 'Locked'}
                      </span>
                    </div>
                    <p className="text-xs text-[#8E97A6] leading-relaxed">{ach.description}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Arena Auras (Cosmetic Psychological Effects) */}
            <section className="space-y-4">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-[#D6B46A]" />
                <h2 className="font-display text-xl font-semibold text-[#DCE1E8]">
                  Psychological Presentation
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {COSMETIC_EFFECTS.map((effect) => {
                  const unlocked = unlockedCosmetics[effect.id];
                  const selected = settings.selectedCosmetic === effect.id;
                  return (
                    <button
                      key={effect.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        soundEngine.playMenuSelect();
                        onSelectCosmetic(effect.id);
                      }}
                      className={`text-left panel-carbon rounded-lg p-5 space-y-2 transition-colors ${
                        selected
                          ? 'border-[#D6B46A]'
                          : unlocked
                          ? 'hover:border-[#DCE1E8]/35'
                          : 'opacity-55 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold uppercase tracking-wider text-[#DCE1E8]">
                          {effect.name}
                        </span>
                        <span className="text-[10px] text-[#D6B46A] uppercase">
                          {selected ? 'Active' : unlocked ? 'Select' : 'Locked'}
                        </span>
                      </div>
                      <p className="text-xs text-[#8E97A6] leading-relaxed">
                        {unlocked ? effect.description : effect.unlockHint}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'history' && (
          <div className="space-y-8 max-w-5xl mx-auto animate-stage-enter">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#DCE1E8]/10 pb-5">
              <div>
                <p className="text-[11px] tracking-[0.24em] uppercase text-[#D6B46A]">
                  Personal Ledger
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#DCE1E8] mt-1">
                  Match History &amp; Rivalries
                </h1>
              </div>
              <span className="text-xs text-[#8E97A6] font-tabular">
                Best Streak: <strong className="text-[#DCE1E8]">{profile?.bestStreak ?? 0}</strong> · Last 10 Duels
              </span>
            </div>

            {rivalries.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg font-semibold text-[#DCE1E8]">
                  Head-to-Head Rivalries
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {rivalries.slice(0, 3).map((r) => (
                    <div key={r.opponentName} className="panel-carbon rounded-lg p-4 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[#DCE1E8]">{r.opponentName}</div>
                        <div className="text-[11px] text-[#8E97A6] mt-0.5">
                          {r.matches} {r.matches === 1 ? 'engagement' : 'engagements'}
                        </div>
                      </div>
                      <div className="font-display font-tabular text-lg font-bold text-[#D6B46A]">
                        {r.wins}–{r.losses}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="panel-carbon rounded-lg p-6">
              {history.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <History className="w-6 h-6 text-[#8E97A6] mx-auto" />
                  <p className="text-sm text-[#DCE1E8] font-medium">No recorded engagements yet</p>
                  <p className="text-xs text-[#8E97A6]">
                    Enter the Arena to record your first ranked duel and unlock rivalry tracking.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE1E8]/12 text-[#8E97A6] uppercase tracking-wider">
                        <th className="pb-3 font-medium">Outcome</th>
                        <th className="pb-3 font-medium">Rival</th>
                        <th className="pb-3 font-medium">Score</th>
                        <th className="pb-3 font-medium">Decisive Event</th>
                        <th className="pb-3 font-medium text-right">Rating</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE1E8]/8 font-tabular">
                      {history.map((item) => (
                        <tr key={item.matchId} className="text-[#DCE1E8]">
                          <td className="py-3.5 pr-4">
                            <span
                              className={`font-semibold uppercase ${
                                item.result === 'win'
                                  ? 'text-[#D6B46A]'
                                  : item.result === 'loss'
                                  ? 'text-[#FF3D59]'
                                  : 'text-[#8E97A6]'
                              }`}
                            >
                              {item.result}
                            </span>
                          </td>
                          <td className="py-3.5 pr-4 font-medium">{item.opponentName}</td>
                          <td className="py-3.5 pr-4">
                            {item.myScore} — {item.opponentScore}
                          </td>
                          <td className="py-3.5 pr-4 text-[#8E97A6] capitalize">{item.winReason}</td>
                          <td
                            className={`py-3.5 text-right font-semibold ${
                              item.eloDelta >= 0 ? 'text-[#D6B46A]' : 'text-[#FF3D59]'
                            }`}
                          >
                            {item.eloDelta >= 0 ? `+${item.eloDelta}` : item.eloDelta}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'friends' && (
          <div className="space-y-8 max-w-4xl mx-auto animate-stage-enter">
            <div className="border-b border-[#DCE1E8]/10 pb-5">
              <p className="text-[11px] tracking-[0.24em] uppercase text-[#D6B46A]">
                Private Duels &amp; Practice
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#DCE1E8] mt-1">
                Challenge a Friend
              </h1>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <section className="panel-carbon rounded-lg p-6 space-y-5">
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-[#D6B46A]" />
                  <h2 className="font-display text-xl font-semibold text-[#DCE1E8]">
                    Private Challenge Link
                  </h2>
                </div>
                <p className="text-xs text-[#8E97A6] leading-relaxed">
                  Send a direct duel invitation to a friend. Opening the link presents your challenge banner and enters matchmaking directly.
                </p>
                <div className="bg-[#090B10] border border-[#DCE1E8]/12 rounded-md px-3.5 py-2.5 text-xs text-[#8E97A6] truncate font-tabular">
                  {typeof window !== 'undefined'
                    ? `${window.location.origin}/?challenge=${encodeURIComponent(profile?.displayName ?? 'Challenger')}`
                    : '/?challenge=Challenger'}
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyChallenge()}
                  className="btn-arena-primary w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-md text-xs font-semibold uppercase tracking-wider text-[#DCE1E8]"
                >
                  {copiedChallenge ? <Check className="w-4 h-4 text-[#D6B46A]" /> : <Copy className="w-4 h-4 text-[#FF3D59]" />}
                  {copiedChallenge ? 'Challenge Link Copied' : 'Copy Challenge Invitation'}
                </button>
              </section>

              <section className="panel-carbon rounded-lg p-6 space-y-5">
                <div className="flex items-center gap-2.5">
                  <Swords className="w-4 h-4 text-[#D6B46A]" />
                  <h2 className="font-display text-xl font-semibold text-[#DCE1E8]">
                    Practice Arena
                  </h2>
                </div>
                <p className="text-xs text-[#8E97A6] leading-relaxed">
                  Warm up in an unranked Best-of-3 endurance session. Experience the Pressure Field, countdown pacing, and break detection without risking competitive rating.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playMenuSelect();
                    onStartPractice();
                  }}
                  className="w-full py-3 px-5 rounded-md border border-[#D6B46A]/55 hover:border-[#D6B46A] bg-[#090B10] text-xs font-semibold uppercase tracking-wider text-[#D6B46A] transition-colors"
                >
                  Launch Practice Arena
                </button>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Sleek Centered Identity Sign-In Modal (no raw technical strings) */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#090B10]/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <div className="max-w-md w-full panel-carbon rounded-lg p-7 space-y-5 relative animate-stage-enter">
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Close sign-in modal"
              className="absolute top-5 right-5 p-1.5 text-[#8E97A6] hover:text-[#DCE1E8] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-1.5 pr-6">
              <div className="text-[11px] tracking-[0.2em] uppercase text-[#D6B46A]">
                Competitor Verification
              </div>
              <h2 id="auth-modal-title" className="font-display text-2xl font-bold text-[#DCE1E8]">
                Enter Ranked Matchmaking
              </h2>
              <p className="text-xs text-[#8E97A6] leading-relaxed">
                {anonymousAuthBlocked
                  ? 'Sign in with Google to save your competitive rating, streak, and match ledger across arenas.'
                  : 'Verify your identity to enter the ranked queue, or warm up immediately in the Practice Arena.'}
              </p>
            </div>

            {authError && !anonymousAuthBlocked && (
              <p className="text-xs text-[#FF3D59]">
                Sign-in could not be completed. Please try again.
              </p>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => void onGoogleSignIn()}
                className="w-full inline-flex items-center justify-center gap-3 py-3.5 px-5 rounded-md bg-[#DCE1E8] hover:bg-white text-[#090B10] text-xs font-semibold uppercase tracking-wider transition-colors"
              >
                <LogIn className="w-4 h-4" />
                Continue with Google
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthModalOpen(false);
                  onStartPractice();
                }}
                className="w-full py-3 px-4 rounded-md border border-[#DCE1E8]/15 hover:border-[#DCE1E8]/35 text-xs font-medium text-[#DCE1E8] transition-colors"
              >
                Warm Up in Practice Arena
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
