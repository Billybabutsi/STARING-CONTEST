import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Sliders } from 'lucide-react';
import { useCamera } from '../camera/CameraProvider';
import type {
  CosmeticEffectId,
  FaceDetectionMetrics,
  LossReason,
} from '../types/game';
import {
  DETECTION_THRESHOLDS,
  evaluateFaceFrame,
  FaceEventTracker,
  type NormalizedLandmark,
} from '../vision/faceDetection';

interface FaceMeshInstance {
  setOptions: (opts: {
    maxNumFaces: number;
    refineLandmarks: boolean;
    minDetectionConfidence: number;
    minTrackingConfidence: number;
  }) => void;
  onResults: (cb: (results: { multiFaceLandmarks?: NormalizedLandmark[][] }) => void) => void;
  send: (input: { image: HTMLVideoElement }) => Promise<void>;
  close?: () => Promise<void>;
}

declare global {
  interface Window {
    FaceMesh?: new (config: { locateFile: (file: string) => string }) => FaceMeshInstance;
  }
}

interface CameraFeedProps {
  variant: 'calibration' | 'arena' | 'corner';
  detectionEnabled: boolean;
  resetSignal?: number;
  cosmeticEffect?: CosmeticEffectId;
  activeBreakFlash?: boolean;
  onMetrics: (metrics: FaceDetectionMetrics) => void;
  onLossTriggered?: (reason: LossReason, clientTs: number) => void;
  onMeshReadyChange?: (ready: boolean) => void;
}

export function CameraFeed({
  variant,
  detectionEnabled,
  resetSignal = 0,
  cosmeticEffect = 'the_stare',
  activeBreakFlash = false,
  onMetrics,
  onLossTriggered,
  onMeshReadyChange,
}: CameraFeedProps) {
  const {
    state,
    error,
    errorKind,
    videoRef,
    isVirtual,
    startCamera,
    setVirtualMode,
  } = useCamera();

  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceMeshRef = useRef<FaceMeshInstance | null>(null);
  const trackerRef = useRef<FaceEventTracker>(new FaceEventTracker());
  const lossFiredForRoundRef = useRef<boolean>(false);
  const lastFrameTimeRef = useRef<number>(performance.now());
  const isSendingRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);

  const virtualActionRef = useRef<'neutral' | 'blink' | 'smile' | 'lookaway'>('neutral');

  const onMetricsRef = useRef(onMetrics);
  const onLossRef = useRef(onLossTriggered);
  const onMeshReadyRef = useRef(onMeshReadyChange);
  const detectionEnabledRef = useRef(detectionEnabled);

  useEffect(() => {
    onMetricsRef.current = onMetrics;
  }, [onMetrics]);

  useEffect(() => {
    onLossRef.current = onLossTriggered;
  }, [onLossTriggered]);

  useEffect(() => {
    onMeshReadyRef.current = onMeshReadyChange;
  }, [onMeshReadyChange]);

  useEffect(() => {
    detectionEnabledRef.current = detectionEnabled;
  }, [detectionEnabled]);

  useEffect(() => {
    trackerRef.current.reset();
    lossFiredForRoundRef.current = false;
  }, [resetSignal]);

  const [faceMeshReady, setFaceMeshReady] = useState<boolean>(false);
  const [meshUnavailable, setMeshUnavailable] = useState<boolean>(false);
  const [faceCenteredLocal, setFaceCenteredLocal] = useState<boolean>(false);
  const [virtualActionUI, setVirtualActionUI] = useState<'neutral' | 'blink' | 'smile' | 'lookaway'>('neutral');

  useEffect(() => {
    onMeshReadyRef.current?.(faceMeshReady);
  }, [faceMeshReady]);

  const processFrameEvaluation = useCallback(
    (frame: ReturnType<typeof evaluateFaceFrame>, nowMs: number) => {
      const dtMs = nowMs - lastFrameTimeRef.current;
      lastFrameTimeRef.current = nowMs;

      const metrics = trackerRef.current.update(frame, dtMs, nowMs);
      setFaceCenteredLocal(metrics.faceCentered);
      onMetricsRef.current(metrics);

      if (
        detectionEnabledRef.current &&
        metrics.activeLoss &&
        !lossFiredForRoundRef.current
      ) {
        lossFiredForRoundRef.current = true;
        onLossRef.current?.(metrics.activeLoss, Date.now());
      }
    },
    []
  );

  useEffect(() => {
    if (detectionEnabled) {
      trackerRef.current.reset();
      lossFiredForRoundRef.current = false;
    }
  }, [detectionEnabled]);

  // Virtual Sensor simulation loop (never touches getUserMedia)
  useEffect(() => {
    if (!isVirtual) return;

    setFaceMeshReady(true);
    setMeshUnavailable(false);
    lastFrameTimeRef.current = performance.now();

    const interval = window.setInterval(() => {
      const action = virtualActionRef.current;
      const nowPerf = performance.now();
      const simulatedFrame = {
        faceDetected: action !== 'lookaway',
        faceCentered: action !== 'lookaway',
        ear: action === 'blink' ? 0.12 : 0.31,
        leftEar: action === 'blink' ? 0.12 : 0.31,
        rightEar: action === 'blink' ? 0.12 : 0.31,
        mar: action === 'smile' ? 0.42 : 0.06,
        smileScore: action === 'smile' ? 0.72 : 0.14,
        headYawDeg: action === 'lookaway' ? 58 : 2,
      };
      processFrameEvaluation(simulatedFrame, nowPerf);
    }, 45);

    return () => {
      window.clearInterval(interval);
    };
  }, [isVirtual, processFrameEvaluation]);

  // Pure display + MediaPipe consumer of the shared CameraProvider video element
  useEffect(() => {
    if (isVirtual || state !== 'granted') {
      setFaceMeshReady(isVirtual);
      setMeshUnavailable(false);
      return;
    }

    let cancelled = false;
    setFaceMeshReady(false);
    setMeshUnavailable(false);
    lastFrameTimeRef.current = performance.now();

    const drawMirroredFrame = () => {
      const video = videoRef.current;
      const canvas = displayCanvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    };

    const startConsumer = async () => {
      // Begin mirrored canvas rendering immediately while MediaPipe finishes initializing
      const renderAndAnalyzeLoop = async () => {
        if (cancelled) return;
        drawMirroredFrame();

        const video = videoRef.current;
        if (
          video &&
          video.readyState >= 2 &&
          !video.paused &&
          faceMeshRef.current &&
          !isSendingRef.current
        ) {
          isSendingRef.current = true;
          try {
            await faceMeshRef.current.send({ image: video });
          } catch {
            // Skip dropped frame silently
          } finally {
            isSendingRef.current = false;
          }
        }

        rafRef.current = requestAnimationFrame(() => {
          void renderAndAnalyzeLoop();
        });
      };

      rafRef.current = requestAnimationFrame(() => {
        void renderAndAnalyzeLoop();
      });

      // Wait for global CDN FaceMesh script if still loading
      let attempts = 0;
      while (!window.FaceMesh && attempts < 25 && !cancelled) {
        await new Promise((r) => window.setTimeout(r, 120));
        attempts += 1;
      }

      if (cancelled) return;

      if (!window.FaceMesh) {
        setMeshUnavailable(true);
        setFaceMeshReady(false);
        return;
      }

      const mesh = new window.FaceMesh({
        locateFile: (file: string) =>
          `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
      });

      mesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.6,
      });

      mesh.onResults((results) => {
        if (cancelled) return;
        const landmarks = results.multiFaceLandmarks?.[0] ?? null;
        const evaluated = evaluateFaceFrame(landmarks);
        processFrameEvaluation(evaluated, performance.now());
      });

      if (cancelled) {
        if (mesh.close) void mesh.close().catch(() => {});
        return;
      }

      faceMeshRef.current = mesh;
      setFaceMeshReady(true);
    };

    void startConsumer();

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      isSendingRef.current = false;
      if (faceMeshRef.current?.close) {
        void faceMeshRef.current.close().catch(() => {});
        faceMeshRef.current = null;
      }
    };
  }, [isVirtual, state, videoRef, processFrameEvaluation]);

  const setVirtualPose = (pose: 'neutral' | 'blink' | 'smile' | 'lookaway') => {
    virtualActionRef.current = pose;
    setVirtualActionUI(pose);
  };

  const cosmeticBorderClass =
    activeBreakFlash
      ? 'border-[#FF3D59] shadow-[0_0_38px_rgba(255,61,89,0.5)]'
      : faceCenteredLocal
      ? cosmeticEffect === 'the_unbreakable'
        ? 'border-[#D6B46A]/65 shadow-[0_0_26px_rgba(214,180,106,0.16)]'
        : cosmeticEffect === 'the_intimidator'
        ? 'border-[#D6B46A]/45 shadow-[0_0_20px_rgba(214,180,106,0.12)]'
        : 'border-[#DCE1E8]/30 shadow-[0_16px_44px_rgba(0,0,0,0.65)]'
      : 'border-[#DCE1E8]/12';

  const containerSizeClass =
    variant === 'corner'
      ? 'w-44 sm:w-52 aspect-[4/3]'
      : variant === 'arena'
      ? 'w-full aspect-[4/3]'
      : 'w-full aspect-[4/3]';

  return (
    <div
      className={`relative overflow-hidden bg-[#141820] border rounded-lg transition-all duration-200 ${containerSizeClass} ${cosmeticBorderClass}`}
      data-testid="camera-feed-container"
    >
      {/* Subtle metallic corner reticles (Obsidian Arena framing) */}
      <span aria-hidden="true" className="pointer-events-none absolute top-2.5 left-2.5 w-3 h-3 border-t border-l border-[#DCE1E8]/40 z-10" />
      <span aria-hidden="true" className="pointer-events-none absolute top-2.5 right-2.5 w-3 h-3 border-t border-r border-[#DCE1E8]/40 z-10" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 left-2.5 w-3 h-3 border-b border-l border-[#DCE1E8]/40 z-10" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2.5 right-2.5 w-3 h-3 border-b border-r border-[#DCE1E8]/40 z-10" />

      {/* Subtle psychological cosmetic indicator ("The Stare" / "The Unbreakable") */}
      {cosmeticEffect === 'the_unbreakable' && (state === 'granted' || isVirtual) && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-2 rounded border border-[#D6B46A]/20 z-10"
        />
      )}

      {/* Mirrored display canvas fed by the single shared CameraProvider <video id="webcam"> */}
      {!isVirtual && state === 'granted' && (
        <canvas
          ref={displayCanvasRef}
          aria-label="Live camera preview"
          className="w-full h-full object-cover"
        />
      )}

      {isVirtual && (
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#090B10] p-4 text-center select-none">
          <svg
            viewBox="0 0 120 90"
            className="w-28 h-20 mb-2"
            aria-label="Virtual test face"
          >
            <ellipse
              cx="60"
              cy="45"
              rx="29"
              ry="35"
              fill="#141820"
              stroke={virtualActionUI === 'lookaway' ? '#FF3D59' : '#DCE1E8'}
              strokeOpacity={virtualActionUI === 'lookaway' ? 0.85 : 0.35}
              strokeWidth="1.6"
            />
            {virtualActionUI !== 'lookaway' ? (
              <>
                {virtualActionUI === 'blink' ? (
                  <>
                    <line x1="42" y1="38" x2="53" y2="38" stroke="#FF3D59" strokeWidth="2.4" strokeLinecap="round" />
                    <line x1="67" y1="38" x2="78" y2="38" stroke="#FF3D59" strokeWidth="2.4" strokeLinecap="round" />
                  </>
                ) : (
                  <>
                    <circle cx="47.5" cy="38" r="3.8" fill="#DCE1E8" />
                    <circle cx="47.5" cy="38" r="1.6" fill="#090B10" />
                    <circle cx="72.5" cy="38" r="3.8" fill="#DCE1E8" />
                    <circle cx="72.5" cy="38" r="1.6" fill="#090B10" />
                  </>
                )}
                {virtualActionUI === 'smile' ? (
                  <path
                    d="M45 56 Q60 67 75 56"
                    stroke="#FF3D59"
                    strokeWidth="2.4"
                    fill="none"
                    strokeLinecap="round"
                  />
                ) : (
                  <line x1="50" y1="59" x2="70" y2="59" stroke="#8E97A6" strokeWidth="2" strokeLinecap="round" />
                )}
              </>
            ) : (
              <text x="60" y="48" textAnchor="middle" fill="#FF3D59" fontSize="9" fontFamily="Sora, sans-serif">
                OFF FRAME
              </text>
            )}
          </svg>
          <span className="text-[11px] tracking-[0.18em] uppercase text-[#8E97A6]">
            Virtual Sensor Active
          </span>
        </div>
      )}

      {/* Standby state: wait for user click before requesting camera */}
      {!isVirtual && state === 'idle' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-3.5 bg-[#090B10]">
          <div className="w-10 h-10 rounded-full bg-[#141820] border border-[#DCE1E8]/15 flex items-center justify-center">
            <Camera className="w-4 h-4 text-[#DCE1E8]" />
          </div>
          <div className="space-y-1 max-w-xs">
            <p className="text-xs font-semibold text-[#DCE1E8] tracking-wide uppercase">
              Camera Standby
            </p>
            <p className="text-xs text-[#8E97A6] leading-relaxed">
              Click below to activate your webcam for local facial landmark calibration.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void startCamera()}
              className="btn-arena-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold tracking-wider uppercase text-[#DCE1E8] whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5 text-[#FF3D59]" />
              Enable Camera
            </button>
            <button
              type="button"
              onClick={() => setVirtualMode(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-md bg-[#141820] border border-[#DCE1E8]/15 hover:border-[#D6B46A] text-xs font-medium text-[#8E97A6] hover:text-[#D6B46A] transition-colors whitespace-nowrap"
            >
              <Sliders className="w-3.5 h-3.5" />
              Virtual Sensor
            </button>
          </div>
        </div>
      )}

      {/* Connecting spinner: disappears once shared video stream is actually playing */}
      {!isVirtual && state === 'initializing' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-3 bg-[#090B10]">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-full border-2 border-[#DCE1E8]/20 border-t-[#D6B46A] animate-spin"
          />
          <p className="text-xs font-medium tracking-wide text-[#DCE1E8]">
            Connecting Camera...
          </p>
        </div>
      )}

      {!isVirtual && state === 'error' && (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-[#090B10] gap-3 overflow-y-auto"
        >
          <div className="w-9 h-9 rounded-full bg-[#141820] border border-[#FF3D59]/35 flex items-center justify-center">
            <Camera className="w-4 h-4 text-[#FF3D59]" />
          </div>
          <div className="space-y-1 max-w-xs">
            <p className="text-xs font-semibold text-[#DCE1E8] tracking-wide uppercase">
              {errorKind === 'denied'
                ? 'Camera Access Needed'
                : errorKind === 'not_found'
                ? 'No Camera Detected'
                : 'Camera Unavailable'}
            </p>
            <p className="text-xs text-[#8E97A6] leading-relaxed">
              {error}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#141820] border border-[#DCE1E8]/20 hover:border-[#DCE1E8]/45 text-xs font-medium text-[#DCE1E8] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Enable Camera
            </button>
            <button
              type="button"
              onClick={() => setVirtualMode(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#141820] border border-[#D6B46A]/45 hover:border-[#D6B46A] text-xs font-medium text-[#D6B46A] transition-colors whitespace-nowrap"
            >
              <Sliders className="w-3.5 h-3.5" />
              Use Virtual Sensor
            </button>
          </div>
        </div>
      )}

      {(state === 'granted' || isVirtual) && (
        <div className="absolute inset-x-0 bottom-0 px-6 py-3 bg-gradient-to-t from-[#090B10]/90 via-[#090B10]/45 to-transparent flex items-center justify-between text-[11px]">
          <span
            className={`font-medium tracking-[0.14em] uppercase ${
              activeBreakFlash || meshUnavailable
                ? 'text-[#FF3D59]'
                : faceCenteredLocal
                ? 'text-[#DCE1E8]'
                : 'text-[#D6B46A]'
            }`}
          >
            {meshUnavailable
              ? 'Face Mesh Unavailable'
              : faceMeshReady
              ? faceCenteredLocal
                ? 'Gaze Aligned'
                : 'Center Your Face'
              : 'Loading Face Mesh...'}
          </span>
          {isVirtual && (
            <button
              type="button"
              onClick={() => setVirtualMode(false)}
              className="text-[#8E97A6] hover:text-[#DCE1E8] text-[11px] underline underline-offset-2 whitespace-nowrap"
            >
              Switch to Webcam
            </button>
          )}
        </div>
      )}

      {isVirtual && (
        <div className="absolute top-2.5 inset-x-3 flex items-center justify-center gap-1.5 z-20">
          {(['neutral', 'blink', 'smile', 'lookaway'] as const).map((pose) => (
            <button
              key={pose}
              type="button"
              onMouseDown={() => setVirtualPose(pose)}
              onMouseUp={() => setVirtualPose('neutral')}
              onMouseLeave={() => {
                if (pose !== 'neutral') setVirtualPose('neutral');
              }}
              onClick={() => {
                setVirtualPose(pose);
                if (pose !== 'neutral') {
                  window.setTimeout(() => setVirtualPose('neutral'), 650);
                }
              }}
              className={`px-2.5 py-1 rounded text-[10px] font-medium uppercase tracking-wider transition-colors ${
                virtualActionUI === pose
                  ? 'bg-[#FF3D59] text-white'
                  : 'bg-[#090B10]/85 border border-[#DCE1E8]/15 text-[#DCE1E8] hover:border-[#DCE1E8]/40'
              }`}
              title={`Simulate ${pose} (> ${
                pose === 'blink'
                  ? DETECTION_THRESHOLDS.BLINK_HOLD_MS
                  : pose === 'smile'
                  ? DETECTION_THRESHOLDS.SMILE_HOLD_MS
                  : pose === 'lookaway'
                  ? DETECTION_THRESHOLDS.LOOKAWAY_HOLD_MS
                  : 0
              }ms)`}
            >
              {pose === 'lookaway' ? 'Look Away' : pose}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
