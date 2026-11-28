// ClashCode sticker pack — hand-drawn SVG stickers (100x100 artboard).
// Every sticker gets a die-cut white outline + printed shadow via the .sticker class.

const INK = '#1D1534';
const S = { stroke: INK, strokeWidth: 3.5, strokeLinejoin: 'round', strokeLinecap: 'round' };

// Tiny cute face used by several stickers
function Face({ x = 50, y = 50, scale = 1, mood = 'happy' }) {
  const eyeY = y - 4 * scale;
  return (
    <g>
      {mood === 'dead' ? (
        <>
          <path d={`M${x - 11 * scale} ${eyeY - 4 * scale} l${7 * scale} ${7 * scale} M${x - 4 * scale} ${eyeY - 4 * scale} l${-7 * scale} ${7 * scale}`} {...S} strokeWidth={3 * scale} fill="none" />
          <path d={`M${x + 4 * scale} ${eyeY - 4 * scale} l${7 * scale} ${7 * scale} M${x + 11 * scale} ${eyeY - 4 * scale} l${-7 * scale} ${7 * scale}`} {...S} strokeWidth={3 * scale} fill="none" />
        </>
      ) : (
        <>
          <circle cx={x - 7.5 * scale} cy={eyeY} r={3.2 * scale} fill={INK} />
          <circle cx={x + 7.5 * scale} cy={eyeY} r={3.2 * scale} fill={INK} />
          <circle cx={x - 6.5 * scale} cy={eyeY - 1.2 * scale} r={1 * scale} fill="#fff" />
          <circle cx={x + 8.5 * scale} cy={eyeY - 1.2 * scale} r={1 * scale} fill="#fff" />
        </>
      )}
      {mood === 'sad' || mood === 'dead' ? (
        <path d={`M${x - 6 * scale} ${y + 9 * scale} q${6 * scale} ${-6 * scale} ${12 * scale} 0`} {...S} strokeWidth={3 * scale} fill="none" />
      ) : mood === 'shock' ? (
        <ellipse cx={x} cy={y + 8 * scale} rx={3.5 * scale} ry={4.5 * scale} fill={INK} />
      ) : (
        <path d={`M${x - 6 * scale} ${y + 5 * scale} q${6 * scale} ${7 * scale} ${12 * scale} 0`} {...S} strokeWidth={3 * scale} fill="none" />
      )}
      <ellipse cx={x - 14 * scale} cy={y + 4 * scale} rx={4 * scale} ry={2.5 * scale} fill="#FF5DA2" opacity="0.55" />
      <ellipse cx={x + 14 * scale} cy={y + 4 * scale} rx={4 * scale} ry={2.5 * scale} fill="#FF5DA2" opacity="0.55" />
    </g>
  );
}

const ART = {
  // "GG!" speech bubble
  gg: (
    <>
      <path d="M14 22 h72 a8 8 0 0 1 8 8 v34 a8 8 0 0 1 -8 8 h-38 l-16 14 v-14 h-18 a8 8 0 0 1 -8 -8 v-34 a8 8 0 0 1 8 -8z" fill="#7B5CFF" {...S} />
      <text x="50" y="58" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="30" fill="#fff" stroke={INK} strokeWidth="1.5" paintOrder="stroke">GG!</text>
      <circle cx="84" cy="16" r="4" fill="#FFD23F" {...S} strokeWidth="2.5" />
    </>
  ),
  // "OOF" speech bubble
  oof: (
    <>
      <path d="M50 10 l9 12 15 -5 -1 15 14 6 -11 10 8 13 -15 2 -2 15 -13 -8 -11 11 -6 -14 -15 1 4 -14 -13 -8 13 -8 -4 -15 15 3z" fill="#FF5DA2" {...S} />
      <text x="50" y="60" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="22" fill="#fff" stroke={INK} strokeWidth="1.5" paintOrder="stroke">OOF</text>
    </>
  ),
  // Cute flame
  fire: (
    <>
      <path d="M50 8 C58 26 80 34 78 60 C77 80 64 92 50 92 C34 92 21 80 22 61 C23 46 33 40 36 28 C42 36 44 40 46 42 C46 30 46 20 50 8z" fill="#FF8A3D" {...S} />
      <path d="M50 44 C56 54 66 60 64 72 C63 82 57 86 50 86 C42 86 36 81 36 72 C36 64 42 60 44 54 C46 58 48 60 49 61 C49 55 49 50 50 44z" fill="#FFD23F" {...S} strokeWidth="3" />
      <Face x={50} y={70} scale={0.7} />
    </>
  ),
  // Rocket
  rocket: (
    <>
      <path d="M40 72 l-10 18 18 -8z M60 72 l10 18 -18 -8z" fill="#FF5DA2" {...S} />
      <path d="M44 80 Q50 98 56 80z" fill="#FFD23F" {...S} strokeWidth="3" />
      <path d="M50 8 C68 22 70 50 62 78 H38 C30 50 32 22 50 8z" fill="#fff" {...S} />
      <path d="M50 8 C58 14 62 22 64 30 H36 C38 22 42 14 50 8z" fill="#FF5DA2" {...S} />
      <circle cx="50" cy="48" r="9" fill="#47C1FF" {...S} />
      <circle cx="47" cy="45" r="2.5" fill="#fff" />
    </>
  ),
  // Starburst with face
  star: (
    <>
      <path d="M50 6 L61 34 L92 36 L68 55 L76 86 L50 69 L24 86 L32 55 L8 36 L39 34z" fill="#FFD23F" {...S} />
      <Face x={50} y={52} scale={0.75} />
      <path d="M86 10 v10 M81 15 h10" {...S} strokeWidth="3" />
      <path d="M14 70 v8 M10 74 h8" {...S} strokeWidth="3" />
    </>
  ),
  // Squashed bug (wrong answer)
  bug: (
    <>
      <path d="M30 44 l-14 -8 M30 56 h-16 M32 68 l-13 9 M70 44 l14 -8 M70 56 h16 M68 68 l13 9" {...S} fill="none" />
      <path d="M40 24 l-8 -10 M60 24 l8 -10" {...S} fill="none" />
      <ellipse cx="50" cy="60" rx="22" ry="27" fill="#2ED3A0" {...S} />
      <path d="M50 34 V86" {...S} />
      <circle cx="50" cy="32" r="13" fill="#2ED3A0" {...S} />
      <Face x={50} y={33} scale={0.55} mood="dead" />
      <circle cx="40" cy="58" r="3.5" fill={INK} />
      <circle cx="61" cy="70" r="3.5" fill={INK} />
    </>
  ),
  // Trophy
  trophy: (
    <>
      <path d="M30 22 H14 v8 c0 12 8 18 18 18 M70 22 H86 v8 c0 12 -8 18 -18 18" fill="none" {...S} />
      <path d="M30 14 H70 V40 C70 54 61 62 50 62 C39 62 30 54 30 40z" fill="#FFD23F" {...S} />
      <path d="M44 62 h12 v12 h-12z" fill="#FF8A3D" {...S} />
      <rect x="32" y="74" width="36" height="12" rx="3" fill="#7B5CFF" {...S} />
      <path d="M50 24 l3.5 7 7.5 1 -5.5 5 1.5 7.5 -7 -3.8 -7 3.8 1.5 -7.5 -5.5 -5 7.5 -1z" fill="#fff" {...S} strokeWidth="2.5" />
    </>
  ),
  // Ghost (empty states)
  ghost: (
    <>
      <path d="M22 50 C22 26 36 12 50 12 C64 12 78 26 78 50 V86 l-9 -7 -9 7 -10 -7 -10 7 -9 -7 -9 7z" fill="#fff" {...S} />
      <Face x={50} y={46} scale={0.85} mood="shock" />
      <path d="M84 20 q6 -4 8 2 M88 30 q5 -2 6 2" {...S} strokeWidth="2.5" fill="none" />
    </>
  ),
  // Coffee mug (loading / waiting)
  coffee: (
    <>
      <path d="M38 12 q-6 8 0 14 q6 6 0 14 M52 10 q-6 8 0 14 q6 6 0 14" {...S} strokeWidth="3" fill="none" />
      <path d="M72 50 h6 a10 10 0 0 1 0 20 h-6" fill="none" {...S} />
      <path d="M20 42 H74 V74 a14 14 0 0 1 -14 14 H34 a14 14 0 0 1 -14 -14z" fill="#47C1FF" {...S} />
      <Face x={47} y={64} scale={0.7} />
    </>
  ),
  // Party popper (success)
  party: (
    <>
      <path d="M14 88 L36 30 L72 66z" fill="#FFD23F" {...S} />
      <path d="M25 60 L44 76 M31 44 L57 70" {...S} strokeWidth="3" fill="none" />
      <circle cx="62" cy="18" r="5" fill="#FF5DA2" {...S} strokeWidth="2.5" />
      <rect x="78" y="30" width="9" height="9" rx="2" transform="rotate(20 82 34)" fill="#2ED3A0" {...S} strokeWidth="2.5" />
      <path d="M48 20 q4 -10 12 -8" {...S} strokeWidth="3" fill="none" />
      <path d="M80 50 q10 -2 10 8" {...S} strokeWidth="3" fill="none" />
      <circle cx="86" cy="76" r="4" fill="#7B5CFF" {...S} strokeWidth="2.5" />
      <path d="M66 36 l6 -6" {...S} strokeWidth="3" />
    </>
  ),
  // Sweaty alarm clock (time running out)
  clock: (
    <>
      <path d="M26 20 l-10 10 M74 20 l10 10" {...S} strokeWidth="5" />
      <circle cx="50" cy="54" r="32" fill="#FF8A3D" {...S} />
      <circle cx="50" cy="54" r="24" fill="#fff" {...S} strokeWidth="3" />
      <path d="M50 54 V38 M50 54 L62 60" {...S} strokeWidth="3.5" fill="none" />
      <path d="M84 40 q6 8 0 12 q-6 -4 0 -12z" fill="#47C1FF" {...S} strokeWidth="2.5" />
      <path d="M34 90 l-4 6 M66 90 l4 6" {...S} strokeWidth="4" />
    </>
  ),
  // Pixel heart
  heart: (
    <>
      <path
        d="M22 22 h18 v6 h6 v6 h8 v-6 h6 v-6 h18 v6 h6 v24 h-6 v6 h-6 v6 h-6 v6 h-6 v6 h-6 v6 h-8 v-6 h-6 v-6 h-6 v-6 h-6 v-6 h-6 v-6 h-6 v-24 h6z"
        fill="#FF5DA2"
        {...S}
        strokeLinejoin="miter"
      />
      <rect x="28" y="30" width="8" height="8" fill="#fff" />
    </>
  ),
  // Lightning bolt
  bolt: (
    <>
      <path d="M58 6 L22 56 H46 L38 94 L80 40 H54z" fill="#FFD23F" {...S} />
      <Face x={52} y={48} scale={0.55} />
    </>
  ),
  // Brain (thinking)
  brain: (
    <>
      <path d="M50 20 C40 10 22 16 22 30 C12 34 12 50 20 56 C16 70 30 80 40 76 C44 84 56 84 60 76 C70 80 84 70 80 56 C88 50 88 34 78 30 C78 16 60 10 50 20z" fill="#FFB8D6" {...S} />
      <path d="M50 22 V76 M36 34 q8 4 4 12 M64 34 q-8 4 -4 12 M34 58 q8 -2 10 6 M66 58 q-8 -2 -10 6" {...S} strokeWidth="3" fill="none" />
    </>
  ),
  // Keyboard key "Ctrl" style key cap with "</>"
  code: (
    <>
      <rect x="12" y="20" width="76" height="62" rx="12" fill="#7B5CFF" {...S} />
      <rect x="12" y="20" width="76" height="52" rx="12" fill="#ECE6FF" {...S} />
      <path d="M38 36 l-12 10 12 10 M62 36 l12 10 -12 10 M54 32 l-8 28" {...S} fill="none" />
    </>
  ),
};

export const STICKER_NAMES = Object.keys(ART);

/**
 * <Sticker name="party" size={64} tilt={-8} />
 */
export function Sticker({ name = 'star', size = 56, tilt = 0, className = '', title, animate }) {
  const art = ART[name] || ART.star;
  const anim = animate === 'float' ? 'animate-float' : animate === 'wiggle' ? 'animate-wiggle' : animate === 'pop' ? 'animate-pop-in' : '';
  return (
    <span
      className={`sticker inline-block shrink-0 ${anim} ${className}`}
      style={{ width: size, height: size, transform: animate === 'float' ? undefined : `rotate(${tilt}deg)`, '--tilt': `${tilt}deg` }}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <svg viewBox="0 0 100 100" width={size} height={size} overflow="visible">
        {art}
      </svg>
    </span>
  );
}

export default Sticker;
