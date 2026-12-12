import { Sliders, Volume2, X } from 'lucide-react';
import { useCamera } from '../camera/CameraProvider';
import { COSMETIC_EFFECTS, getUnlockedCosmetics } from '../game/rules';
import type {
  ArenaSettings,
  CosmeticEffectId,
  UserProfile,
} from '../types/game';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: ArenaSettings;
  onUpdateSettings: (patch: Partial<ArenaSettings>) => void;
  profile: UserProfile | null;
  faceMeshReady: boolean;
  onRerunOnboarding: () => void;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  profile,
  faceMeshReady,
  onRerunOnboarding,
}: SettingsModalProps) {
  const { state: cameraState, errorKind, isVirtual, setVirtualMode } = useCamera();
  if (!open) return null;

  const unlocked = getUnlockedCosmetics(profile);
  const networkOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  const cameraLabel = isVirtual
    ? 'VIRTUAL SENSOR'
    : cameraState === 'granted'
    ? 'ACTIVE'
    : cameraState === 'initializing'
    ? 'CONNECTING'
    : cameraState === 'error'
    ? errorKind === 'denied'
      ? 'PERMISSION NEEDED'
      : errorKind === 'not_found'
      ? 'NOT DETECTED'
      : 'UNAVAILABLE'
    : 'STANDBY';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#090B10]/85 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="max-w-lg w-full panel-carbon rounded-lg p-6 sm:p-7 space-y-6 max-h-[90vh] overflow-y-auto relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="absolute top-5 right-5 p-1.5 rounded-md text-[#8E97A6] hover:text-[#DCE1E8] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div>
          <p className="text-[11px] tracking-[0.2em] uppercase text-[#D6B46A]">
            Arena Preferences
          </p>
          <h2 id="settings-modal-title" className="font-display text-2xl font-bold text-[#DCE1E8] mt-0.5">
            Settings &amp; Diagnostics
          </h2>
        </div>

        {/* Audio Controls */}
        <section className="space-y-3 border-t border-[#DCE1E8]/10 pt-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#DCE1E8]">
              <Volume2 className="w-3.5 h-3.5 text-[#D6B46A]" />
              Sound Design
            </span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ muted: !settings.muted })}
              className="text-xs text-[#DCE1E8] underline underline-offset-2"
            >
              {settings.muted ? 'Unmute Audio' : 'Mute All'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1.5 block">
              <div className="flex justify-between text-[#8E97A6]">
                <span>Master</span>
                <span className="font-tabular">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(settings.masterVolume * 100)}
                onChange={(e) => onUpdateSettings({ masterVolume: Number(e.target.value) / 100 })}
                className="w-full accent-[#D6B46A]"
              />
            </label>
            <label className="space-y-1.5 block">
              <div className="flex justify-between text-[#8E97A6]">
                <span>Impacts</span>
                <span className="font-tabular">{Math.round(settings.effectsVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(settings.effectsVolume * 100)}
                onChange={(e) => onUpdateSettings({ effectsVolume: Number(e.target.value) / 100 })}
                className="w-full accent-[#D6B46A]"
              />
            </label>
            <label className="space-y-1.5 block">
              <div className="flex justify-between text-[#8E97A6]">
                <span>Tension Bed</span>
                <span className="font-tabular">{Math.round(settings.tensionVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(settings.tensionVolume * 100)}
                onChange={(e) => onUpdateSettings({ tensionVolume: Number(e.target.value) / 100 })}
                className="w-full accent-[#D6B46A]"
              />
            </label>
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer text-xs">
            <span className="text-[#8E97A6]">Reduced-Intensity Mode (gentler audio &amp; lighting)</span>
            <input
              type="checkbox"
              checked={settings.reducedIntensity}
              onChange={(e) => onUpdateSettings({ reducedIntensity: e.target.checked })}
              className="accent-[#D6B46A] w-4 h-4"
            />
          </label>
        </section>

        {/* Cosmetic Psychological Effects */}
        <section className="space-y-3 border-t border-[#DCE1E8]/10 pt-4">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#DCE1E8]">
            Arena Aura (Cosmetic)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {COSMETIC_EFFECTS.map((effect) => {
              const isUnlocked = unlocked[effect.id];
              const isSelected = settings.selectedCosmetic === effect.id;
              return (
                <button
                  key={effect.id}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onUpdateSettings({ selectedCosmetic: effect.id as CosmeticEffectId })}
                  className={`text-left p-3 rounded-md border transition-colors ${
                    isSelected
                      ? 'bg-[#090B10] border-[#D6B46A] text-[#DCE1E8]'
                      : isUnlocked
                      ? 'bg-[#090B10]/60 border-[#DCE1E8]/12 hover:border-[#DCE1E8]/35 text-[#DCE1E8]'
                      : 'bg-[#090B10]/30 border-[#DCE1E8]/6 text-[#646D7C] cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{effect.name}</span>
                    <span className="text-[10px] text-[#D6B46A]">
                      {isSelected ? 'Equipped' : isUnlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#8E97A6] mt-1 leading-snug">
                    {isUnlocked ? effect.description : effect.unlockHint}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Calm Player Diagnostics */}
        <section className="space-y-3 border-t border-[#DCE1E8]/10 pt-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#DCE1E8]">
              <Sliders className="w-3.5 h-3.5 text-[#D6B46A]" />
              System Readiness
            </span>
            <button
              type="button"
              onClick={() => setVirtualMode(!isVirtual)}
              className="text-xs text-[#D6B46A] hover:underline"
            >
              {isVirtual ? 'Use Physical Webcam' : 'Enable Virtual Sensor'}
            </button>
          </div>

          <div className="bg-[#090B10] border border-[#DCE1E8]/10 rounded-md p-3.5 space-y-2 text-xs font-tabular">
            <div className="flex justify-between">
              <span className="text-[#8E97A6]">CAMERA CONNECTION</span>
              <span className="text-[#DCE1E8]">{cameraLabel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8E97A6]">NETWORK CONNECTION</span>
              <span className="text-[#DCE1E8]">{networkOnline ? 'STABLE' : 'OFFLINE'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8E97A6]">FACE TRACKING</span>
              <span className="text-[#DCE1E8]">{faceMeshReady ? 'READY' : 'CALIBRATING'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onRerunOnboarding();
            }}
            className="w-full py-2.5 px-4 rounded-md border border-[#DCE1E8]/15 hover:border-[#DCE1E8]/35 text-xs text-[#DCE1E8] transition-colors"
          >
            Re-run Camera &amp; Entry Calibration
          </button>
        </section>
      </div>
    </div>
  );
}
