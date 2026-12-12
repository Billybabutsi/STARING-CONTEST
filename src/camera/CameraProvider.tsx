import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { CameraPermissionState } from '../types/game';

export type CameraErrorKind = 'denied' | 'not_found' | 'error' | null;

export interface CameraContextValue {
  state: CameraPermissionState;
  error: string;
  errorKind: CameraErrorKind;
  videoRef: RefObject<HTMLVideoElement | null>;
  isVirtual: boolean;
  setVirtualMode: (enabled: boolean) => void;
  startCamera: () => Promise<boolean>;
  stopCamera: () => void;
}

const CameraContext = createContext<CameraContextValue | null>(null);

function CameraDebugOverlay({
  state,
  error,
  isVirtual,
  videoRef,
}: {
  state: CameraPermissionState;
  error: string;
  isVirtual: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  const [readyState, setReadyState] = useState<number>(0);

  useEffect(() => {
    const sync = () => {
      setReadyState(videoRef.current?.readyState ?? 0);
    };
    sync();
    const timer = window.setInterval(sync, 250);
    return () => window.clearInterval(timer);
  }, [videoRef]);

  return (
    <div
      aria-hidden="true"
      data-testid="camera-debug-overlay"
      className="fixed bottom-2.5 left-2.5 z-50 pointer-events-none bg-[#090B10]/90 border border-[#DCE1E8]/20 rounded px-2.5 py-1.5 text-[11px] font-mono text-[#DCE1E8] max-w-sm shadow-lg"
    >
      <div>
        cam: <span className="text-[#D6B46A]">{isVirtual ? 'virtual' : state}</span> · readyState:{' '}
        <span className="text-[#D6B46A]">{readyState}</span>
      </div>
      {error && <div className="text-[#FF3D59] truncate">err: {error}</div>}
    </div>
  );
}

export function CameraProvider({ children }: { children: ReactNode }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);

  const [isVirtual, setIsVirtualState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('virtual') === '1';
  });

  const [state, setState] = useState<CameraPermissionState>('idle');
  const [error, setError] = useState<string>('');
  const [errorKind, setErrorKind] = useState<CameraErrorKind>(null);

  const isVirtualRef = useRef<boolean>(isVirtual);
  const stateRef = useRef<CameraPermissionState>(state);

  useEffect(() => {
    isVirtualRef.current = isVirtual;
  }, [isVirtual]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const stopCamera = useCallback(() => {
    sessionRef.current += 1;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.onloadedmetadata = null;
      videoRef.current.onplaying = null;
      videoRef.current.onerror = null;
      videoRef.current.srcObject = null;
    }

    if (isMountedRef.current) {
      setState('idle');
      setError('');
      setErrorKind(null);
    }
  }, []);

  const startCamera = useCallback(async (): Promise<boolean> => {
    // If the user explicitly clicked Enable Camera while in virtual mode, switch back to webcam.
    if (isVirtualRef.current) {
      isVirtualRef.current = false;
      setIsVirtualState(false);
    }

    // Reuse existing live stream if already granted — never call getUserMedia again.
    const existingStream = streamRef.current;
    const existingVideo = videoRef.current;
    if (
      existingStream &&
      existingStream.getVideoTracks().some((t) => t.readyState === 'live') &&
      existingVideo &&
      existingVideo.srcObject === existingStream &&
      stateRef.current === 'granted'
    ) {
      return true;
    }

    // Avoid duplicate concurrent acquisition if already connecting.
    if (stateRef.current === 'initializing') {
      return false;
    }

    stopCamera();
    const sessionId = sessionRef.current;

    setState('initializing');
    stateRef.current = 'initializing';
    setError('');
    setErrorKind(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setState('error');
      setErrorKind('error');
      setError('Could not access camera. Browser does not support webcam access.');
      return false;
    }

    const videoElement = videoRef.current;
    if (!videoElement) {
      setState('error');
      setErrorKind('error');
      setError('Could not access camera. Shared video element is not mounted.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      if (!isMountedRef.current || sessionRef.current !== sessionId) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }

      streamRef.current = stream;
      videoElement.srcObject = stream;

      await new Promise<void>((resolve, reject) => {
        let settled = false;

        const cleanupListeners = () => {
          videoElement.onloadedmetadata = null;
          videoElement.onplaying = null;
          videoElement.onerror = null;
        };

        const finish = () => {
          if (settled) return;
          settled = true;
          cleanupListeners();
          resolve();
        };

        const fail = (message: string) => {
          if (settled) return;
          settled = true;
          cleanupListeners();
          reject(new Error(message));
        };

        const triggerPlay = () => {
          videoElement
            .play()
            .then(() => {
              if (videoElement.readyState >= 2 && !videoElement.paused) {
                finish();
              }
            })
            .catch((playErr: unknown) => {
              const msg = playErr instanceof Error ? playErr.message : String(playErr);
              fail(`Video playback was blocked (${msg}).`);
            });
        };

        videoElement.onplaying = () => {
          finish();
        };

        videoElement.onerror = () => {
          fail('Video stream failed to decode.');
        };

        videoElement.onloadedmetadata = () => {
          triggerPlay();
        };

        if (videoElement.readyState >= 1) {
          triggerPlay();
        }

        window.setTimeout(() => {
          if (!settled) {
            if (videoElement.readyState >= 2 && !videoElement.paused) {
              finish();
            } else {
              fail('Timed out waiting for camera video stream to start playing.');
            }
          }
        }, 8000);
      });

      if (!isMountedRef.current || sessionRef.current !== sessionId) {
        return false;
      }

      // If hardware stream stops unexpectedly later, reflect clean idle/error state.
      stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (sessionRef.current === sessionId && isMountedRef.current) {
            setState('error');
            setErrorKind('error');
            setError('Camera stream disconnected.');
          }
        };
      });

      setState('granted');
      stateRef.current = 'granted';
      return true;
    } catch (err: unknown) {
      if (!isMountedRef.current || sessionRef.current !== sessionId) return false;
      console.error('Camera error: ', err);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }

      const errObj = err as { name?: string; message?: string };
      const errName = errObj?.name ?? '';
      const errMessage = errObj?.message || 'Unknown camera error';

      setState('error');
      stateRef.current = 'error';

      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setErrorKind('denied');
        setError(`Could not access camera. Please check permissions. Error: ${errMessage}`);
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setErrorKind('not_found');
        setError(`No camera device was detected. Error: ${errMessage}`);
      } else {
        setErrorKind('error');
        setError(`Could not access camera. Error: ${errMessage}`);
      }

      return false;
    }
  }, [stopCamera]);

  const setVirtualMode = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        stopCamera();
        isVirtualRef.current = true;
        setIsVirtualState(true);
      } else {
        isVirtualRef.current = false;
        setIsVirtualState(false);
        setState('idle');
        setError('');
        setErrorKind(null);
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopCamera();
    };
  }, [stopCamera]);

  return (
    <CameraContext.Provider
      value={{
        state,
        error,
        errorKind,
        videoRef,
        isVirtual,
        setVirtualMode,
        startCamera,
        stopCamera,
      }}
    >
      {/* Single session-wide hidden video element (kept off-screen at full opacity=0, not display:none, so frames decode continuously) */}
      <video
        id="webcam"
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-hidden="true"
        className="fixed -left-[9999px] -top-[9999px] w-[640px] h-[480px] opacity-0 pointer-events-none"
      />
      {children}
      {import.meta.env.DEV && (
        <CameraDebugOverlay
          state={state}
          error={error}
          isVirtual={isVirtual}
          videoRef={videoRef}
        />
      )}
    </CameraContext.Provider>
  );
}

export function useCamera(): CameraContextValue {
  const ctx = useContext(CameraContext);
  if (!ctx) {
    throw new Error('useCamera must be used within a CameraProvider.');
  }
  return ctx;
}
