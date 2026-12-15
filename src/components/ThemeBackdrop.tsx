import React, { useState } from 'react';
import type { ThemeId } from '../types/air';

export const THEME_BACKDROP_IMAGES: Record<ThemeId, string> = {
  clouds: '/src/assets/images/theme_clouds_sky_1797369811919.jpg',
  skyline: '/src/assets/images/theme_city_skyline_1797369812366.jpg',
  mountain: '/src/assets/images/theme_alpine_mountain_1797369813076.jpg',
  lake: '/src/assets/images/theme_serene_lake_1797369812969.jpg',
};

interface ThemeBackdropProps {
  theme: ThemeId;
  darkMode: boolean;
}

export const ThemeBackdrop: React.FC<ThemeBackdropProps> = ({ theme, darkMode }) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const imageSrc = THEME_BACKDROP_IMAGES[theme];
  const hasFailed = Boolean(failedImages[theme]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none transition-all duration-500"
      style={{
        background:
          'linear-gradient(155deg, var(--air-bg-from) 0%, var(--air-bg-via) 50%, var(--air-bg-to) 100%)',
      }}
    >
      {!hasFailed && (
        <img
          key={theme}
          src={imageSrc}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedImages((prev) => ({ ...prev, [theme]: true }))}
          className={`w-full h-full object-cover transition-all duration-700 scale-[1.02] ${
            darkMode
              ? theme === 'clouds'
                ? 'brightness-[0.42] contrast-[1.18] saturate-[0.75] hue-rotate-[8deg]'
                : 'brightness-[0.52] contrast-[1.14] saturate-[1.08]'
              : 'brightness-[1.0] contrast-[1.02] saturate-[1.05]'
          }`}
        />
      )}

      {/* Atmospheric mood scrim for Dark / Light legibility */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background: darkMode
            ? 'linear-gradient(180deg, rgba(6, 12, 24, 0.42) 0%, rgba(6, 12, 24, 0.56) 100%)'
            : 'linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(15, 23, 42, 0.14) 100%)',
        }}
      />
    </div>
  );
};
