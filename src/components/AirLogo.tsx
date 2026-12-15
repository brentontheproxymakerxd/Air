import React from 'react';

interface AirLogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
  wordmarkClassName?: string;
}

export const AirLogo: React.FC<AirLogoProps> = ({
  size = 34,
  className = '',
  showWordmark = false,
  wordmarkClassName = '',
}) => {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="airCloudFill" x1="8" y1="10" x2="40" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.96" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.65" />
          </linearGradient>
        </defs>
        {/* Minimalist stylized cloud */}
        <path
          d="M15.5 31.5H33.5C37.366 31.5 40.5 28.366 40.5 24.5C40.5 20.935 37.835 17.992 34.388 17.556C33.248 12.931 29.073 9.5 24.1 9.5C18.395 9.5 13.733 13.998 13.509 19.65C10.125 20.214 7.5 23.153 7.5 26.7C7.5 29.351 9.649 31.5 12.3 31.5H15.5Z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="url(#airCloudFill)"
          fillOpacity="0.18"
        />
        {/* Subtle wind / air current lines */}
        <path
          d="M11 36.2H31.5C33.157 36.2 34.5 34.857 34.5 33.2"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M16.5 40.2H26.5"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity="0.72"
        />
      </svg>
      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight whitespace-nowrap shrink-0 ${wordmarkClassName}`}
        >
          Air
        </span>
      )}
    </span>
  );
};
