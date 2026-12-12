import { useEffect, useState } from 'react';
import { ArrowRight, Camera, Check, ShieldCheck, Sliders, UserCheck } from 'lucide-react';
import { useCamera } from '../camera/CameraProvider';
import type {
  FaceDetectionMetrics,
  UserProfile,
} from '../types/game';
import { soundEngine } from '../utils/sound';
import { CameraFeed } from './CameraFeed';

interface OnboardingSequenceProps {
  profile: UserProfile | null;
  authLoading: boolean;
  anonymousAuthBlocked: boolean;
  authError: string | null;
  latestMetrics: FaceDetectionMetrics;
  onMetrics: (metrics: FaceDetectionMetrics) => void;
  onGoogleSignIn: () => Promise<void>;
  onUpdateHandle: (name: string) => Promise<void>;
  onEnterPractice: () => void;
  onComplete: () => void;
}

type OnboardingStep = 'welcome' | 'identity' | 'camera' | 'calibration' | 'ready';

export function OnboardingSequence({
  profile,
  authLoading,
  anonymousAuthBlocked,
  authError,
  latestMetrics,
  onMetrics,
  onGoogleSignIn,
  onUpdateHandle,
  onEnterPractice,
  onComplete,
}: OnboardingSequenceProps) {
  const { state: cameraState, isVirtual, startCamera, setVirtualMode } = useCamera();
  const [step, setStep] = useState<OnboardingStep>('welcome');
  const [handleInput, setHandleInput] = useState<string>(profile?.displayName ?? '');
  const [savingHandle, setSavingHandle] = useState<boolean>(false);
  const [meshReady, setMeshReady] = useState<boolean>(false);

  useEffect(() => {
    if (profile?.displayName && !handleInput) {
      setHandleInput(profile.displayName);
    }
  }, [profile?.displayName, handleInput]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (step !== 'welcome') return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        soundEngine.playMenuSelect();
        setStep('identity');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step]);

  const handleSaveIdentityAndAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    soundEngine.playMenuSelect();
    if (profile && handleInput.trim() && handleInput.trim() !== profile.displayName) {
      setSavingHandle(true);
      try {
        await onUpdateHandle(handleInput.trim());
      } finally {
        setSavingHandle(false);
      }
    }
    setStep('camera');
  };

  const handleEnableCamera = () => {
    soundEngine.playMenuSelect();
    void startCamera();
    setStep('calibration');
  };

  const faceDetectedCheck = latestMetrics.faceDetected;
  const eyesVisibleCheck = latestMetrics.faceDetected && latestMetrics.ear > 0.14;
  const lightingAndFrameCheck = latestMetrics.faceCentered;
  const calibrationPassed = faceDetectedCheck && eyesVisibleCheck && lightingAndFrameCheck;

  const calibrationGuidance = !faceDetectedCheck
    ? 'Position yourself in front of the lens or activate Virtual Sensor.'
    : !lightingAndFrameCheck
    ? 'Move closer and center your eyes inside the frame.'
    : !eyesVisibleCheck
    ? 'Keep both eyes open and clear of glare.'
    : 'Optimal optical tracking confirmed.';

  const stepIndex =
    step === 'welcome'
      ? 1
      : step === 'identity'
      ? 2
      : step === 'camera'
      ? 3
      : step === 'calibration'
      ? 4
      : 5;

  return (
    <div className="min-h-screen bg-obsidian-arena relative flex flex-col justify-between">
      <div className="bg-obsidian-grain pointer-events-none fixed inset-0" aria-hidden="true" />

      {/* Minimal Top Bar */}
      <header className="relative z-10 px-6 py-5 max-w-6xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <circle cx="14" cy="14" r="12" stroke="#DCE1E8" strokeOpacity="0.35" strokeWidth="1.2" />
            <path d="M5 14C7.8 9.6 10.8 7.8 14 7.8C17.2 7.8 20.2 9.6 23 14C20.2 18.4 17.2 20.2 14 20.2C10.8 20.2 7.8 18.4 5 14Z" stroke="#DCE1E8" strokeWidth="1.4" />
            <circle cx="14" cy="14" r="3" fill="#FF3D59" />
          </svg>
          <span className="font-display text-lg font-semibold tracking-[0.18em] text-[#DCE1E8] whitespace-nowrap">
            STARE DUEL
          </span>
        </div>

        <div className="flex items-center gap-6 text-xs text-[#8E97A6]">
          <span className="font-tabular tracking-widest uppercase">
            Entry {stepIndex} / 5
          </span>
          <button
            type="button"
            onClick={() => {
              soundEngine.playMenuSelect();
              onComplete();
            }}
            className="text-[#8E97A6] hover:text-[#DCE1E8] transition-colors whitespace-nowrap"
          >
            Enter Lobby Directly
          </button>
        </div>
      </header>

      {/* Main Centered Editorial Stage */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-8">
        {step === 'welcome' && (
          <section className="max-w-3xl w-full text-center space-y-8 animate-stage-enter">
            <div className="space-y-4">
              <p className="text-xs tracking-[0.28em] uppercase text-[#D6B46A]">
                Obsidian Arena · Season I
              </p>
              <h1
                className="font-display text-5xl sm:text-7xl font-bold tracking-tight text-[#DCE1E8] leading-[1.02]"
                style={{ textWrap: 'balance' }}
              >
                THE WORLD IS WATCHING.{' '}
                <span className="text-[#8E97A6]">YOUR EYES WILL DECIDE.</span>
              </h1>
              <p className="text-sm sm:text-base text-[#8E97A6] max-w-xl mx-auto leading-relaxed">
                A competitive arena built around the most uncompromising test of composure. Look your opponent in the eye, hold your nerve, and never blink first.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  soundEngine.playMenuSelect();
                  setStep('identity');
                }}
                className="btn-arena-primary inline-flex items-center justify-center gap-3 px-10 py-4 rounded-md text-sm font-semibold tracking-[0.16em] uppercase text-[#DCE1E8] whitespace-nowrap"
              >
                Enter The Arena
                <ArrowRight className="w-4 h-4 text-[#FF3D59]" />
              </button>
            </div>

            <p className="text-xs text-[#646D7C] tracking-wide">
              Best of 3 Rounds · Real-Time Facial Landmark Adjudication · Ranked Ladder
            </p>
          </section>
        )}

        {step === 'identity' && (
          <section className="max-w-lg w-full panel-carbon rounded-lg p-8 space-y-6 animate-stage-enter">
            <div className="space-y-2">
              <p className="text-[11px] tracking-[0.22em] uppercase text-[#D6B46A]">
                Step 02 · Competitor Profile
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#DCE1E8]">
                YOUR COMPETITIVE IDENTITY.
              </h2>
              <p className="text-xs text-[#8E97A6] leading-relaxed">
                Establish your handle and rating ledger before stepping onto the arena floor.
              </p>
            </div>

            {profile ? (
              <form onSubmit={handleSaveIdentityAndAdvance} className="space-y-5">
                <div className="space-y-2">
                  <label htmlFor="onboarding-handle" className="block text-xs tracking-wider uppercase text-[#8E97A6]">
                    Competitor Handle
                  </label>
                  <input
                    id="onboarding-handle"
                    type="text"
                    maxLength={32}
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    placeholder="Choose your handle"
                    className="w-full bg-[#090B10] border border-[#DCE1E8]/15 focus:border-[#D6B46A] rounded-md px-4 py-3 text-sm text-[#DCE1E8] focus:outline-none transition-colors"
                  />
                </div>

                <div className="flex items-center gap-2 text-xs text-[#8E97A6] pt-1">
                  <UserCheck className="w-4 h-4 text-[#D6B46A] shrink-0" />
                  <span>
                    Signed in as <strong className="text-[#DCE1E8]">{profile.displayName}</strong> · Starting rating <span className="font-tabular text-[#DCE1E8]">{profile.elo}</span>
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={savingHandle}
                  className="btn-arena-primary w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-md text-xs font-semibold tracking-[0.16em] uppercase text-[#DCE1E8]"
                >
                  {savingHandle ? 'Saving Identity...' : 'Continue to Camera Setup'}
                  <ArrowRight className="w-4 h-4 text-[#FF3D59]" />
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="bg-[#090B10] border border-[#DCE1E8]/10 rounded-md p-4 space-y-2">
                  <p className="text-xs font-medium text-[#DCE1E8]">
                    {authLoading
                      ? 'Preparing your competitor credentials...'
                      : 'Sign in to track your competitive rating and match history'}
                  </p>
                  <p className="text-xs text-[#8E97A6] leading-relaxed">
                    {anonymousAuthBlocked
                      ? 'Ranked matchmaking uses a verified account so your ELO rating, streak, and rivalries stay yours across sessions.'
                      : 'Connect your account to save ranked progress, or jump straight into the Practice Arena.'}
                  </p>
                </div>

                {authError && !anonymousAuthBlocked && (
                  <p className="text-xs text-[#FF3D59] leading-relaxed">
                    Sign-in could not be completed right now. You can retry or practice offline.
                  </p>
                )}

                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void onGoogleSignIn()}
                  className="w-full inline-flex items-center justify-center gap-3 py-3.5 px-5 rounded-md bg-[#DCE1E8] hover:bg-white text-[#090B10] text-xs font-semibold tracking-wider uppercase transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  Continue with Google
                </button>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playMenuSelect();
                      setStep('camera');
                    }}
                    className="py-3 px-4 rounded-md bg-[#090B10] border border-[#DCE1E8]/15 hover:border-[#DCE1E8]/35 text-xs font-medium text-[#DCE1E8] transition-colors"
                  >
                    Continue to Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playMenuSelect();
                      onEnterPractice();
                    }}
                    className="py-3 px-4 rounded-md bg-[#090B10] border border-[#D6B46A]/40 hover:border-[#D6B46A] text-xs font-medium text-[#D6B46A] transition-colors"
                  >
                    Practice Arena
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {step === 'camera' && (
          <section className="max-w-lg w-full panel-carbon rounded-lg p-8 space-y-6 animate-stage-enter">
            <div className="space-y-2">
              <p className="text-[11px] tracking-[0.22em] uppercase text-[#D6B46A]">
                Step 03 · Optical Authorization
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#DCE1E8]">
                THE MATCH REQUIRES YOUR EYES.
              </h2>
              <p className="text-xs text-[#8E97A6] leading-relaxed">
                Stare Duel needs camera access to measure eyelid closure, smiles, and head rotation during rounds. Your camera preview appears only after you authorize access.
              </p>
            </div>

            <div className="bg-[#090B10] border border-[#DCE1E8]/10 rounded-md p-4 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#D6B46A] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-[#8E97A6] leading-relaxed">
                <p className="text-[#DCE1E8] font-medium">How your camera frames are handled</p>
                <p>
                  Video frames are analyzed locally in your browser using MediaPipe facial landmarks. Only match timing and break events are sent to the match server—no video frames or recordings are transmitted or stored.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={handleEnableCamera}
                className="btn-arena-primary w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-md text-xs font-semibold tracking-[0.16em] uppercase text-[#DCE1E8]"
              >
                <Camera className="w-4 h-4 text-[#FF3D59]" />
                Enable Camera
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playMenuSelect();
                  setVirtualMode(true);
                  setStep('calibration');
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-md bg-transparent border border-[#DCE1E8]/12 hover:border-[#DCE1E8]/30 text-xs text-[#8E97A6] hover:text-[#DCE1E8] transition-colors"
              >
                <Sliders className="w-3.5 h-3.5" />
                No webcam available? Calibrate with Virtual Sensor
              </button>
            </div>
          </section>
        )}

        {step === 'calibration' && (
          <section className="max-w-3xl w-full panel-carbon rounded-lg p-6 sm:p-8 space-y-6 animate-stage-enter">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <p className="text-[11px] tracking-[0.22em] uppercase text-[#D6B46A]">
                  Step 04 · Arena Calibration
                </p>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#DCE1E8]">
                  ARENA CALIBRATION
                </h2>
                <p className="text-xs text-[#8E97A6]">
                  Let&apos;s make sure your camera can see your eyes clearly before entering the arena.
                </p>
              </div>
              <span className="text-xs font-medium text-[#DCE1E8] whitespace-nowrap">
                {calibrationPassed ? 'Ready for Match' : 'Checking Alignment'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-7">
                <CameraFeed
                  variant="calibration"
                  detectionEnabled={false}
                  onMetrics={onMetrics}
                  onMeshReadyChange={setMeshReady}
                />
              </div>

              <div className="md:col-span-5 space-y-4">
                <div className="space-y-2.5">
                  {[
                    { label: 'Face detected', ok: faceDetectedCheck },
                    { label: 'Eyes clearly visible', ok: eyesVisibleCheck },
                    { label: 'Framing & light suitable', ok: lightingAndFrameCheck },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between py-2.5 px-3.5 rounded-md bg-[#090B10] border border-[#DCE1E8]/10 text-xs"
                    >
                      <span className="text-[#DCE1E8]">{item.label}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          item.ok ? 'text-[#D6B46A]' : 'text-[#8E97A6]'
                        }`}
                      >
                        {item.ok && <Check className="w-3.5 h-3.5" />}
                        {item.ok ? 'Verified' : 'Pending'}
                      </span>
                    </div>
                  ))}
                </div>

                <p className="text-xs text-[#8E97A6] leading-relaxed">
                  {calibrationGuidance}
                </p>

                <div className="text-[11px] text-[#646D7C] font-tabular">
                  Sensor:{' '}
                  {isVirtual
                    ? 'Virtual'
                    : cameraState === 'granted'
                    ? 'Active'
                    : cameraState === 'initializing'
                    ? 'Connecting'
                    : cameraState === 'error'
                    ? 'Unavailable'
                    : 'Standby'}{' '}
                  · Tracking: {meshReady ? 'Ready' : 'Loading'}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playMenuSelect();
                    setStep('ready');
                  }}
                  className="btn-arena-primary w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-md text-xs font-semibold tracking-[0.16em] uppercase text-[#DCE1E8]"
                >
                  {calibrationPassed ? 'Confirm Calibration' : 'Proceed to Readiness'}
                  <ArrowRight className="w-4 h-4 text-[#FF3D59]" />
                </button>
              </div>
            </div>
          </section>
        )}

        {step === 'ready' && (
          <section className="max-w-lg w-full panel-carbon animate-light-sweep relative overflow-hidden rounded-lg p-8 text-center space-y-6 animate-stage-enter">
            <div className="space-y-3 relative z-10">
              <p className="text-[11px] tracking-[0.24em] uppercase text-[#D6B46A]">
                Step 05 · Clearance Granted
              </p>
              <h2 className="font-display text-4xl font-bold tracking-tight text-[#DCE1E8]">
                YOUR FIRST DUEL AWAITS.
              </h2>
              <p className="text-xs text-[#8E97A6] leading-relaxed">
                Your camera is calibrated. Your identity is verified. Step into the lobby to challenge ranked rivals or warm up in the Practice Arena.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-[#090B10] border border-[#DCE1E8]/10 rounded-md p-4 relative z-10">
              <div className="text-left">
                <div className="text-[#646D7C] uppercase tracking-wider text-[10px]">Identity</div>
                <div className="text-[#DCE1E8] font-medium mt-0.5 truncate">
                  {profile?.displayName ?? 'Practice Guest'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[#646D7C] uppercase tracking-wider text-[10px]">Optical Feed</div>
                <div className="text-[#D6B46A] font-medium mt-0.5">
                  {isVirtual ? 'Virtual Sensor' : 'Camera Ready'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playMenuSelect();
                onComplete();
              }}
              className="btn-arena-primary relative z-10 w-full inline-flex items-center justify-center gap-2.5 py-4 px-6 rounded-md text-xs font-semibold tracking-[0.18em] uppercase text-[#DCE1E8]"
            >
              Enter Lobby
              <ArrowRight className="w-4 h-4 text-[#FF3D59]" />
            </button>
          </section>
        )}
      </main>

      <footer className="relative z-10 px-6 py-4 max-w-6xl w-full mx-auto flex items-center justify-between text-[11px] text-[#646D7C]">
        <span>One Look. Two Players. No Blinking.</span>
        <span>Privacy-First Local Landmark Detection</span>
      </footer>
    </div>
  );
}
