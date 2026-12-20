/**
 * Pure, React-free official LHSE (ລັດວິສາຫະກິດຖືຮຸ້ນລາວ — Lao Holding State Enterprise)
 * vector logo generator for UI, official A4 print templates, and direct PDF export.
 *
 * Uses explicit inline geometry (no <use href="#...">) so html2canvas, jsPDF,
 * and every browser print engine rasterize the emblem with 100% fidelity.
 */

export interface LhseLogoSvgOptions {
  sizePx?: number;
  includeLockup?: boolean;
  idPrefix?: string;
  ariaLabel?: string;
  style?: string;
}

const TURBINE_ANGLES = [0, 51.4, 102.8, 154.3, 205.7, 257.1, 308.6];

function buildTurbineGroup(cx: number, cy: number, blueFill: string): string {
  const blades = TURBINE_ANGLES.map(
    (deg) => `<path d="M 0,-4 C 6,-18 16,-20 12,-8 C 9,-1 4,-1 0,-4 Z" transform="rotate(${deg})" />`
  ).join('');
  const highlights = TURBINE_ANGLES.map(
    (deg) => `<path d="M 1,-6 C 5,-14 11,-15 9,-8" transform="rotate(${deg})" />`
  ).join('');

  return `<g transform="translate(${cx} ${cy})">
    <circle cx="0" cy="0" r="24" fill="#FFFFFF" />
    <g fill="${blueFill}">${blades}</g>
    <g fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round">${highlights}</g>
    <circle cx="0" cy="0" r="4.8" fill="#FFFFFF" stroke="#000088" stroke-width="1.2" />
  </g>`;
}

export function getLhseLogoSvgString(options: LhseLogoSvgOptions = {}): string {
  const {
    sizePx = 64,
    includeLockup = false,
    idPrefix = 'lhse',
    ariaLabel = 'Official LHSE Seal — ລັດວິສາຫະກິດຖືຮຸ້ນລາວ (LAO HOLDING STATE ENTERPRISE)',
    style = ''
  } = options;

  const p = idPrefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'lhse';
  const width = sizePx;
  const height = includeLockup ? Math.round(sizePx * 1.24) : sizePx;
  const viewBox = includeLockup ? '0 0 400 496' : '0 0 400 400';
  const styleAttr = style ? ` style="${style}"` : '';

  const leftTurbine = buildTurbineGroup(55, 202, `url(#${p}_blueInk)`);
  const rightTurbine = buildTurbineGroup(345, 202, `url(#${p}_blueInk)`);

  const lockupMarkup = includeLockup
    ? `
  <text x="200" y="446" text-anchor="middle" font-family="'Phetsarath OT', 'Phetsarath', 'Noto Sans Lao', sans-serif" font-size="38" font-weight="700" fill="#000099">ລັດວິສາຫະກິດຖືຮຸ້ນລາວ</text>
  <text x="200" y="482" text-anchor="middle" font-family="'Plus Jakarta Sans', Arial, sans-serif" font-size="21.5" font-weight="800" fill="#000099" letter-spacing="0.4">LAO HOLDING STATE ENTERPRISE</text>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}" role="img" aria-label="${ariaLabel}"${styleAttr}>
  <title>ລັດວິສາຫະກິດຖືຮຸ້ນລາວ — LAO HOLDING STATE ENTERPRISE · LAO STATE ENTERPRISE HOLDING (LHSE)</title>
  <defs>
    <linearGradient id="${p}_ringRed" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FF2828" />
      <stop offset="50%" stop-color="#EB0E0E" />
      <stop offset="100%" stop-color="#C90808" />
    </linearGradient>
    <linearGradient id="${p}_blueInk" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0612A6" />
      <stop offset="100%" stop-color="#00007A" />
    </linearGradient>
    <linearGradient id="${p}_globeSky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#0A98DF" />
      <stop offset="100%" stop-color="#0077B8" />
    </linearGradient>
    <linearGradient id="${p}_leafGreen" x1="0%" y1="0%" x2="100%" y2="40%">
      <stop offset="0%" stop-color="#89C962" />
      <stop offset="55%" stop-color="#76B951" />
      <stop offset="100%" stop-color="#5FA13D" />
    </linearGradient>
    <clipPath id="${p}_globeClip">
      <circle cx="200" cy="202" r="102" />
    </clipPath>
  </defs>
  <circle cx="200" cy="200" r="190" fill="#FFFFFF" stroke="#8C0505" stroke-width="2.5" />
  <circle cx="200" cy="200" r="181" fill="#FFFFFF" stroke="url(#${p}_ringRed)" stroke-width="14" />
  <circle cx="200" cy="200" r="174" fill="none" stroke="#B20808" stroke-width="1.2" opacity="0.55" />
  <g font-family="'Phetsarath OT', 'Phetsarath', 'Noto Sans Lao', sans-serif" font-weight="700" fill="url(#${p}_blueInk)" stroke="#000055" stroke-width="0.9" text-anchor="middle">
    <text x="200" y="79" font-size="54" transform="rotate(-40 200 200)">ລ</text>
    <text x="200" y="75" font-size="54">ຮ</text>
    <text x="200" y="79" font-size="54" transform="rotate(40 200 200)">ລ</text>
  </g>
  ${leftTurbine}
  ${rightTurbine}
  <g clip-path="url(#${p}_globeClip)" fill="none" stroke="url(#${p}_globeSky)" stroke-width="9.5">
    <line x1="200" y1="96" x2="200" y2="308" />
    <ellipse cx="200" cy="202" rx="52" ry="102" />
    <path d="M 112,138 Q 200,174 288,138" />
    <path d="M 112,266 Q 200,230 288,266" />
  </g>
  <circle cx="200" cy="202" r="102" fill="none" stroke="url(#${p}_globeSky)" stroke-width="10" />
  <circle cx="200" cy="202" r="107" fill="none" stroke="#005B8F" stroke-width="0.9" opacity="0.5" />
  <path d="M 103,228 C 108,162 162,155 212,179 C 254,199 283,199 299,172 C 302,218 272,243 224,236 C 180,230 144,196 103,228 Z" fill="#FFFFFF" />
  <path d="M 108,223 C 115,171 159,165 209,186 C 249,203 277,203 294,179 C 296,214 270,234 226,228 C 181,222 146,192 108,223 Z" fill="url(#${p}_leafGreen)" stroke="#3F7A29" stroke-width="2" stroke-linejoin="round" />
  <path d="M 113,217 C 148,187 185,196 223,209 C 252,218 275,212 289,190" fill="none" stroke="#4F8F34" stroke-width="3" stroke-linecap="round" />
  <g fill="none" stroke="#4F8F34" stroke-width="2.2" stroke-linecap="round" opacity="0.88">
    <path d="M 136,200 C 139,190 145,183 151,179" />
    <path d="M 164,196 C 169,187 175,182 182,180" />
    <path d="M 192,201 C 199,194 205,190 212,189" />
    <path d="M 220,209 C 228,203 235,200 242,199" />
    <path d="M 250,213 C 259,208 267,202 273,195" />
    <path d="M 176,199 C 183,207 190,213 198,217" />
    <path d="M 206,206 C 213,214 221,220 230,223" />
    <path d="M 237,213 C 245,219 253,222 262,221" />
  </g>
  <g font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="52" fill="url(#${p}_blueInk)" stroke="#000055" stroke-width="0.6" text-anchor="middle">
    <text x="200" y="352" transform="rotate(42 200 200)">L</text>
    <text x="200" y="357" transform="rotate(14 200 200)">H</text>
    <text x="200" y="357" transform="rotate(-14 200 200)">S</text>
    <text x="200" y="352" transform="rotate(-42 200 200)">E</text>
  </g>${lockupMarkup}
</svg>`;
}

/**
 * Encodes the official LHSE SVG into a safe UTF-8 data URI suitable for <img> tags
 * inside html2canvas PDF rendering (avoids inline SVG foreignObject/gradient quirks).
 */
export function getLhseLogoDataUri(sizePx = 64): string {
  const svg = getLhseLogoSvgString({ sizePx, idPrefix: 'lhseImg' });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
