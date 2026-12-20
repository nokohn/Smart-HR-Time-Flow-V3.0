import React from 'react';

export interface LhseLogoProps {
  size?: number;
  variant?: 'emblem' | 'lockup';
  className?: string;
  ariaLabel?: string;
}

/**
 * Official LHSE (ລັດວິສາຫະກິດຖືຮຸ້ນລາວ · LAO HOLDING STATE ENTERPRISE) vector brand mark.
 * Uses unique per-instance SVG definition IDs so multiple logos on one screen never collide.
 */
export const LhseLogo: React.FC<LhseLogoProps> = ({
  size = 40,
  variant = 'emblem',
  className = '',
  ariaLabel = 'Official LHSE Seal'
}) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const p = `lhse_${uid}`;

  const emblemSvg = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 400 400"
      role="img"
      aria-label={ariaLabel}
      className={variant === 'emblem' ? `shrink-0 ${className}` : 'shrink-0'}
    >
      <title>ລັດວິສາຫະກິດຖືຮຸ້ນລາວ — LAO HOLDING STATE ENTERPRISE (LHSE)</title>
      <defs>
        <linearGradient id={`${p}_ringRed`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FF2828" />
          <stop offset="50%" stopColor="#EB0E0E" />
          <stop offset="100%" stopColor="#C90808" />
        </linearGradient>
        <linearGradient id={`${p}_blueInk`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0612A6" />
          <stop offset="100%" stopColor="#00007A" />
        </linearGradient>
        <linearGradient id={`${p}_globeSky`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0A98DF" />
          <stop offset="100%" stopColor="#0077B8" />
        </linearGradient>
        <linearGradient id={`${p}_leafGreen`} x1="0%" y1="0%" x2="100%" y2="40%">
          <stop offset="0%" stopColor="#89C962" />
          <stop offset="55%" stopColor="#76B951" />
          <stop offset="100%" stopColor="#5FA13D" />
        </linearGradient>
        <g id={`${p}_turbine`}>
          <circle cx="0" cy="0" r="24" fill="#FFFFFF" />
          <g fill={`url(#${p}_blueInk)`}>
            {[0, 51.4, 102.8, 154.3, 205.7, 257.1, 308.6].map((deg) => (
              <path
                key={deg}
                d="M 0,-4 C 6,-18 16,-20 12,-8 C 9,-1 4,-1 0,-4 Z"
                transform={`rotate(${deg})`}
              />
            ))}
          </g>
          <g fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round">
            {[0, 51.4, 102.8, 154.3, 205.7, 257.1, 308.6].map((deg) => (
              <path key={deg} d="M 1,-6 C 5,-14 11,-15 9,-8" transform={`rotate(${deg})`} />
            ))}
          </g>
          <circle cx="0" cy="0" r="4.8" fill="#FFFFFF" stroke="#000088" strokeWidth="1.2" />
        </g>
        <clipPath id={`${p}_globeClip`}>
          <circle cx="200" cy="202" r="102" />
        </clipPath>
      </defs>

      <circle cx="200" cy="200" r="190" fill="#FFFFFF" stroke="#8C0505" strokeWidth="2.5" />
      <circle
        cx="200"
        cy="200"
        r="181"
        fill="#FFFFFF"
        stroke={`url(#${p}_ringRed)`}
        strokeWidth="14"
      />
      <circle cx="200" cy="200" r="174" fill="none" stroke="#B20808" strokeWidth="1.2" opacity="0.55" />

      <g
        fontFamily="'Phetsarath OT', 'Phetsarath', 'Noto Sans Lao', sans-serif"
        fontWeight="700"
        fill={`url(#${p}_blueInk)`}
        stroke="#000055"
        strokeWidth="0.9"
        textAnchor="middle"
      >
        <text x="200" y="79" fontSize="54" transform="rotate(-40 200 200)">
          ລ
        </text>
        <text x="200" y="75" fontSize="54">
          ຮ
        </text>
        <text x="200" y="79" fontSize="54" transform="rotate(40 200 200)">
          ລ
        </text>
      </g>

      <use href={`#${p}_turbine`} transform="translate(55 202)" />
      <use href={`#${p}_turbine`} transform="translate(345 202)" />

      <g clipPath={`url(#${p}_globeClip)`} fill="none" stroke={`url(#${p}_globeSky)`} strokeWidth="9.5">
        <line x1="200" y1="96" x2="200" y2="308" />
        <ellipse cx="200" cy="202" rx="52" ry="102" />
        <path d="M 112,138 Q 200,174 288,138" />
        <path d="M 112,266 Q 200,230 288,266" />
      </g>
      <circle cx="200" cy="202" r="102" fill="none" stroke={`url(#${p}_globeSky)`} strokeWidth="10" />
      <circle cx="200" cy="202" r="107" fill="none" stroke="#005B8F" strokeWidth="0.9" opacity="0.5" />

      <path
        d="M 103,228 C 108,162 162,155 212,179 C 254,199 283,199 299,172 C 302,218 272,243 224,236 C 180,230 144,196 103,228 Z"
        fill="#FFFFFF"
      />
      <path
        d="M 108,223 C 115,171 159,165 209,186 C 249,203 277,203 294,179 C 296,214 270,234 226,228 C 181,222 146,192 108,223 Z"
        fill={`url(#${p}_leafGreen)`}
        stroke="#3F7A29"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M 113,217 C 148,187 185,196 223,209 C 252,218 275,212 289,190"
        fill="none"
        stroke="#4F8F34"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <g fill="none" stroke="#4F8F34" strokeWidth="2.2" strokeLinecap="round" opacity="0.88">
        <path d="M 136,200 C 139,190 145,183 151,179" />
        <path d="M 164,196 C 169,187 175,182 182,180" />
        <path d="M 192,201 C 199,194 205,190 212,189" />
        <path d="M 220,209 C 228,203 235,200 242,199" />
        <path d="M 250,213 C 259,208 267,202 273,195" />
        <path d="M 176,199 C 183,207 190,213 198,217" />
        <path d="M 206,206 C 213,214 221,220 230,223" />
        <path d="M 237,213 C 245,219 253,222 262,221" />
      </g>

      <g
        fontFamily="Georgia, 'Times New Roman', serif"
        fontWeight="700"
        fontSize="52"
        fill={`url(#${p}_blueInk)`}
        stroke="#000055"
        strokeWidth="0.6"
        textAnchor="middle"
      >
        <text x="200" y="352" transform="rotate(42 200 200)">
          L
        </text>
        <text x="200" y="357" transform="rotate(14 200 200)">
          H
        </text>
        <text x="200" y="357" transform="rotate(-14 200 200)">
          S
        </text>
        <text x="200" y="352" transform="rotate(-42 200 200)">
          E
        </text>
      </g>
    </svg>
  );

  if (variant === 'emblem') {
    return emblemSvg;
  }

  return (
    <div className={`inline-flex flex-col items-center text-center select-none ${className}`}>
      {emblemSvg}
      <div className="mt-2.5 leading-tight">
        <div className="font-lao font-bold text-base sm:text-lg text-[#000099] dark:text-sky-200 tracking-normal">
          ລັດວິສາຫະກິດຖືຮຸ້ນລາວ
        </div>
        <div className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.06em] text-[#000099] dark:text-sky-300 mt-0.5">
          LAO HOLDING STATE ENTERPRISE
        </div>
      </div>
    </div>
  );
};
