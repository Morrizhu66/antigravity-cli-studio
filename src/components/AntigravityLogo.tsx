import React, { useId } from 'react';

export const AntigravityLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 24,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const baseGrad = `agyGemBase_${uid}`;
  const redGrad = `agyGemRed_${uid}`;
  const yellowGrad = `agyGemYellow_${uid}`;
  const greenGrad = `agyGemGreen_${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <defs>
        {/* Base Google Blue (#4285F4) anchoring top/right */}
        <linearGradient id={baseGrad} x1="48" y1="14" x2="18" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="55%" stopColor="#4285F4" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        {/* Red glow on left arm */}
        <radialGradient id={redGrad} cx="14" cy="31" r="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EA4335" stopOpacity="1" />
          <stop offset="65%" stopColor="#EA4335" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#EA4335" stopOpacity="0" />
        </radialGradient>
        {/* Yellow glow on lower-left */}
        <radialGradient id={yellowGrad} cx="21" cy="43" r="19" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBC04" stopOpacity="0.98" />
          <stop offset="65%" stopColor="#FBBC04" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#FBBC04" stopOpacity="0" />
        </radialGradient>
        {/* Green glow on bottom tip */}
        <radialGradient id={greenGrad} cx="32" cy="51" r="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34A853" stopOpacity="0.96" />
          <stop offset="65%" stopColor="#34A853" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#34A853" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`agyClip_${uid}`}>
          <path d="M32 10.5C33.1 22.8 39.2 28.9 51.5 30C39.2 31.1 33.1 37.2 32 49.5C30.9 37.2 24.8 31.1 12.5 30C24.8 28.9 30.9 22.8 32 10.5Z" />
        </clipPath>
      </defs>

      {/* Crisp white Apple squircle */}
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="15"
        fill="#FFFFFF"
        stroke="rgba(15, 23, 42, 0.1)"
        strokeWidth="1.25"
      />

      {/* Four-color Google Gemini concave sparkle */}
      <g clipPath={`url(#agyClip_${uid})`}>
        <rect x="10" y="9" width="44" height="44" fill={`url(#${baseGrad})`} />
        <rect x="10" y="9" width="44" height="44" fill={`url(#${redGrad})`} />
        <rect x="10" y="9" width="44" height="44" fill={`url(#${yellowGrad})`} />
        <rect x="10" y="9" width="44" height="44" fill={`url(#${greenGrad})`} />
      </g>

      {/* Minimalist dark-charcoal '>' chevron in lower-right */}
      <path
        d="M44.5 42.5L50 47L44.5 51.5"
        stroke="#1F242D"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};
