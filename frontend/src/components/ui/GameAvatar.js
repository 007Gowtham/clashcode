'use client';

/**
 * Built-in player avatars (images in /public/avatars). Keys must match ProfileService.AVATARS on the backend.
 * Each character sits on its own colour gradient inside a circle.
 */
export const GAME_AVATARS = [
  { key: 'blaze', label: 'Blaze', bg: ['#FFD7A8', '#F97316'] },
  { key: 'shade', label: 'Shade', bg: ['#C7D2FE', '#4338CA'] },
  { key: 'violet', label: 'Violet', bg: ['#F5D0FE', '#A21CAF'] },
  { key: 'frost', label: 'Frost', bg: ['#CFFAFE', '#0E7490'] },
  { key: 'striker', label: 'Striker', bg: ['#BFDBFE', '#1D4ED8'] },
  { key: 'nova', label: 'Nova', bg: ['#E9D5FF', '#7C3AED'] },
];

export const isGameAvatar = (key) => GAME_AVATARS.some((a) => a.key === key);

/** Renders one avatar inside a circle; size is in px (or pass "100%" with a sized className). */
export default function GameAvatar({ avatar, size = 40, className = '', title }) {
  const info = GAME_AVATARS.find((a) => a.key === avatar);
  const [from, to] = info?.bg || ['#E2E8F0', '#64748B'];
  const dim = typeof size === 'number' ? `${size}px` : size;
  return (
    <span
      role="img"
      aria-label={title || info?.label || 'Avatar'}
      className={`relative inline-block shrink-0 overflow-hidden rounded-full isolate aspect-square ${className}`}
      style={{
        width: dim,
        height: dim,
        clipPath: 'circle(50% at 50% 50%)',
        background: `radial-gradient(circle at 30% 25%, ${from} 0%, ${to} 78%)`,
      }}
    >
      {/* soft light behind the head */}
      <span className="pointer-events-none absolute left-1/2 top-[18%] w-[70%] h-[70%] -translate-x-1/2 rounded-full bg-white/25 blur-[6px]" />
      {info && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/avatars/${info.key}.webp`}
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full object-cover"
        />
      )}
      <span className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-black/10" />
    </span>
  );
}
