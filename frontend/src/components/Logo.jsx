import { useId } from 'react';

/*
  Knektpay logo, built from the brand book:
  - Wordmark: "knekt" + a mango cowrie on a cord + "pay", set in Bricolage Grotesque.
  - Symbol: a paper cowrie on a forest tile (app icon, avatar, favicon).
  Never place the symbol next to the wordmark: the cowrie would appear twice.

  The cowrie geometry is shared with frontend/scripts/make-brand-icons.cjs, which
  draws the PNG icons. Change both together.
*/

export const BRAND = {
  forest: '#0b4f3a',
  mango: '#ffa63d',
  ink: '#10241c',
  paper: '#f7faf8'
};

// Shell outline and slit curve in a 100 x 100 box. The cowrie leans left a little.
const SHELL = { cx: 50, cy: 50, rx: 27, ry: 35, rotate: -14 };
const SLIT = [[50, 14], [40, 38], [60, 62], [50, 86]];
const SLIT_HALF_WIDTH = 7.5;
const TOOTH_COUNT = 8;

function slitPoint(t) {
  const [a, b, c, d] = SLIT;
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]);
}

function slitTangent(t) {
  const [a, b, c, d] = SLIT;
  const u = 1 - t;
  const v = [0, 1].map((i) => 3 * u * u * (b[i] - a[i]) + 6 * u * t * (c[i] - b[i]) + 3 * t * t * (d[i] - c[i]));
  const len = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / len, v[1] / len];
}

const SLIT_PATH = `M${SLIT[0].join(' ')} C${SLIT[1].join(' ')} ${SLIT[2].join(' ')} ${SLIT[3].join(' ')}`;

// Little teeth: short bars that reach in from both edges of the slit.
const TEETH = Array.from({ length: TOOTH_COUNT }, (_, i) => {
  const t = 0.12 + (i * 0.76) / (TOOTH_COUNT - 1);
  const [x, y] = slitPoint(t);
  const [tx, ty] = slitTangent(t);
  const nx = -ty;
  const ny = tx;
  const outer = SLIT_HALF_WIDTH + 1.5;
  const inner = SLIT_HALF_WIDTH - 4;
  return [
    [x + nx * outer, y + ny * outer, x + nx * inner, y + ny * inner],
    [x - nx * outer, y - ny * outer, x - nx * inner, y - ny * inner]
  ];
}).flat();

/** The cowrie on its own. `shell` is the shell and teeth colour, `slit` is the colour of the opening. */
export function Cowrie({ shell, slit, viewBox = '21 14 58 72', className, style }) {
  const clipId = useId();
  const { cx, cy, rx, ry, rotate } = SHELL;
  const transform = `rotate(${rotate} ${cx} ${cy})`;
  return (
    <svg viewBox={viewBox} className={className} style={style} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clipId}>
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} transform={transform} />
        </clipPath>
      </defs>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={shell} transform={transform} />
      <g clipPath={`url(#${clipId})`}>
        <path d={SLIT_PATH} fill="none" stroke={slit} strokeWidth={SLIT_HALF_WIDTH * 2} />
        {TEETH.map(([x1, y1, x2, y2], i) => (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={shell} strokeWidth="4.6" strokeLinecap="round" />
        ))}
      </g>
    </svg>
  );
}

/**
  The wordmark. It scales with font-size.
  variant "dark" is for paper and white grounds, "light" is for forest and dark grounds.
  Pass `ground` (the background colour) when it is not forest, so the cowrie's slit matches it.
*/
export function Wordmark({ variant = 'dark', ground, className = '' }) {
  const onDark = variant === 'light';
  return (
    <span className={`kp-logo kp-logo--${variant} ${className}`.trim()} role="img" aria-label="Knektpay">
      <span aria-hidden="true">knekt</span>
      <span className="kp-logo__cord" aria-hidden="true" />
      <Cowrie className="kp-logo__shell" shell={BRAND.mango} slit={ground || (onDark ? BRAND.forest : BRAND.ink)} />
      <span className="kp-logo__cord" aria-hidden="true" />
      <span aria-hidden="true">pay</span>
    </span>
  );
}

/** The cowrie on a forest tile. Use it where the name already appears or there is no room for the wordmark. */
export function Symbol({ size = 40, label = 'Knektpay' }) {
  return (
    <span className="kp-symbol" style={{ width: size, height: size }} role="img" aria-label={label}>
      <Cowrie shell={BRAND.paper} slit={BRAND.forest} viewBox="12 10 76 80" />
    </span>
  );
}

export default Wordmark;
