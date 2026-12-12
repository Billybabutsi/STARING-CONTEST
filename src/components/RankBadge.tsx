import type { RankTier } from '../types/game';

interface RankBadgeProps {
  tier: RankTier;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  elevated?: boolean;
}

const SIZE_MAP = {
  xs: 24,
  sm: 32,
  md: 48,
  lg: 72,
  xl: 96,
} as const;

export function RankBadge({ tier, size = 'md', elevated = false }: RankBadgeProps) {
  const dim = SIZE_MAP[size];

  const glowStyle =
    tier === 'Grandmaster'
      ? 'drop-shadow(0 0 18px rgba(214, 180, 106, 0.5))'
      : tier === 'Master'
      ? 'drop-shadow(0 0 14px rgba(255, 61, 89, 0.35))'
      : tier === 'Gold'
      ? 'drop-shadow(0 0 12px rgba(214, 180, 106, 0.35))'
      : elevated
      ? 'drop-shadow(0 0 14px rgba(220, 225, 232, 0.25))'
      : undefined;

  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 64 64"
      fill="none"
      aria-label={`${tier} rank emblem`}
      className="shrink-0 transition-transform duration-300"
      style={glowStyle ? { filter: glowStyle } : undefined}
    >
      {/* Bronze: The Initiate — clean obsidian-bronze hex plate with single iris */}
      {tier === 'Bronze' && (
        <>
          <polygon
            points="32,6 54,18 54,46 32,58 10,46 10,18"
            fill="#1D1614"
            stroke="#A46B48"
            strokeWidth="2"
          />
          <polygon
            points="32,12 48,21 48,43 32,52 16,43 16,21"
            fill="#2B1E18"
            stroke="#C78A63"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <path
            d="M19 32C22.8 26.8 27.3 24.4 32 24.4C36.7 24.4 41.2 26.8 45 32C41.2 37.2 36.7 39.6 32 39.6C27.3 39.6 22.8 37.2 19 32Z"
            fill="#090B10"
            stroke="#C78A63"
            strokeWidth="1.6"
          />
          <circle cx="32" cy="32" r="4" fill="#C78A63" />
          <circle cx="32" cy="32" r="1.5" fill="#DCE1E8" />
        </>
      )}

      {/* Silver: The Observer — brushed platinum-silver shield with twin horizon blades */}
      {tier === 'Silver' && (
        <>
          <path
            d="M32 5L55 15V33C55 46.5 45.2 55.2 32 59.5C18.8 55.2 9 46.5 9 33V15L32 5Z"
            fill="#141820"
            stroke="#A5B0C0"
            strokeWidth="2"
          />
          <path d="M9 28H20M44 28H55" stroke="#DCE1E8" strokeWidth="1.6" strokeLinecap="round" />
          <path
            d="M32 12L48 19V32.5C48 42.3 41.2 49.1 32 52.5C22.8 49.1 16 42.3 16 32.5V19L32 12Z"
            fill="#1D2430"
            stroke="#DCE1E8"
            strokeOpacity="0.35"
            strokeWidth="1"
          />
          <path
            d="M20 32C23.6 26.6 27.6 24 32 24C36.4 24 40.4 26.6 44 32C40.4 37.4 36.4 40 32 40C27.6 40 23.6 37.4 20 32Z"
            fill="#090B10"
            stroke="#DCE1E8"
            strokeWidth="1.6"
          />
          <circle cx="32" cy="32" r="4.5" fill="#DCE1E8" />
          <circle cx="32" cy="32" r="1.8" fill="#090B10" />
        </>
      )}

      {/* Gold: The Focused — champagne gold bevel crest with vertical alignment needle */}
      {tier === 'Gold' && (
        <>
          <path
            d="M32 4L56 16L49 48L32 60L15 48L8 16L32 4Z"
            fill="#1D1A12"
            stroke="#D6B46A"
            strokeWidth="2"
          />
          <path
            d="M32 10L49 19L44 44L32 53L20 44L15 19L32 10Z"
            fill="#292316"
            stroke="#F0D492"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <line x1="32" y1="9" x2="32" y2="21" stroke="#D6B46A" strokeWidth="1.5" />
          <line x1="32" y1="43" x2="32" y2="55" stroke="#D6B46A" strokeWidth="1.5" />
          <path
            d="M18 32C22 25.8 27 23 32 23C37 23 42 25.8 46 32C42 38.2 37 41 32 41C27 41 22 38.2 18 32Z"
            fill="#090B10"
            stroke="#D6B46A"
            strokeWidth="1.8"
          />
          <circle cx="32" cy="32" r="5" fill="#D6B46A" />
          <circle cx="32" cy="32" r="2" fill="#FFF7DF" />
        </>
      )}

      {/* Platinum: The Unbroken — twin-winged faceted octagon with cool platinum core */}
      {tier === 'Platinum' && (
        <>
          <path
            d="M8 22L18 14L24 7H40L46 14L56 22L52 44L32 59L12 44L8 22Z"
            fill="#141B24"
            stroke="#DCE1E8"
            strokeWidth="2"
          />
          <polygon
            points="32,12 48,22 44,44 32,53 20,44 16,22"
            fill="#1C2836"
            stroke="#A5C3D8"
            strokeWidth="1.2"
          />
          <path
            d="M12 24L20 27M52 24L44 27M15 39L22 36M49 39L42 36"
            stroke="#DCE1E8"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />
          <path
            d="M18 32C22 26 26.8 23.2 32 23.2C37.2 23.2 42 26 46 32C42 38 37.2 40.8 32 40.8C26.8 40.8 22 38 18 32Z"
            fill="#090B10"
            stroke="#DCE1E8"
            strokeWidth="1.8"
          />
          <polygon points="32,27 37,32 32,37 27,32" fill="#DCE1E8" />
          <circle cx="32" cy="32" r="1.8" fill="#090B10" />
        </>
      )}

      {/* Diamond: The Dominant — razor-cut prism star with inner refractive facets */}
      {tier === 'Diamond' && (
        <>
          <polygon
            points="32,3 54,18 59,36 44,56 20,56 5,36 10,18"
            fill="#121A28"
            stroke="#B6D2EE"
            strokeWidth="2"
          />
          <polygon
            points="32,9 49,21 51,37 32,52 13,37 15,21"
            fill="#1A2940"
            stroke="#DCE1E8"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <path
            d="M32 9V22M32 42V52M13 37L23 33M51 37L41 33M15 21L24 27M49 21L40 27"
            stroke="#B6D2EE"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <path
            d="M17 32C21.5 25.5 26.6 22.8 32 22.8C37.4 22.8 42.5 25.5 47 32C42.5 38.5 37.4 41.2 32 41.2C26.6 41.2 21.5 38.5 17 32Z"
            fill="#090B10"
            stroke="#DCE1E8"
            strokeWidth="1.8"
          />
          <polygon points="32,26 38,32 32,38 26,32" fill="#B6D2EE" />
          <circle cx="32" cy="32" r="2" fill="#FFFFFF" />
        </>
      )}

      {/* Master: The Elite — obsidian crown & crimson-edged sovereign sigil */}
      {tier === 'Master' && (
        <>
          <path
            d="M10 18L22 8L32 14L42 8L54 18L50 47L32 60L14 47L10 18Z"
            fill="#1A1016"
            stroke="#FF3D59"
            strokeWidth="2"
          />
          <path
            d="M16 21L24 13L32 18L40 13L48 21L45 43L32 53L19 43L16 21Z"
            fill="#141820"
            stroke="#DCE1E8"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          <path
            d="M17 32C21.5 25.5 26.6 22.8 32 22.8C37.4 22.8 42.5 25.5 47 32C42.5 38.5 37.4 41.2 32 41.2C26.6 41.2 21.5 38.5 17 32Z"
            fill="#090B10"
            stroke="#FF3D59"
            strokeWidth="1.8"
          />
          <circle cx="32" cy="32" r="5.5" fill="#FF3D59" />
          <circle cx="32" cy="32" r="2.2" fill="#DCE1E8" />
        </>
      )}

      {/* Grandmaster: The Untouchable — champagne-gold solar halo + twin sovereign wings */}
      {tier === 'Grandmaster' && (
        <>
          <circle cx="32" cy="32" r="27" stroke="#D6B46A" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 3" />
          <path
            d="M6 25L18 14L26 6L32 11L38 6L46 14L58 25L50 48L32 60L14 48L6 25Z"
            fill="#1A160E"
            stroke="#D6B46A"
            strokeWidth="2"
          />
          <path
            d="M13 27L22 18L32 12L42 18L51 27L45 44L32 53L19 44L13 27Z"
            fill="#0E1118"
            stroke="#F4DCA2"
            strokeOpacity="0.6"
            strokeWidth="1.2"
          />
          <path
            d="M17 32C21.5 25.5 26.6 22.8 32 22.8C37.4 22.8 42.5 25.5 47 32C42.5 38.5 37.4 41.2 32 41.2C26.6 41.2 21.5 38.5 17 32Z"
            fill="#090B10"
            stroke="#D6B46A"
            strokeWidth="2"
          />
          <polygon points="32,26 38,32 32,38 26,32" fill="#D6B46A" />
          <circle cx="32" cy="32" r="2.2" fill="#FFFFFF" />
        </>
      )}
    </svg>
  );
}
