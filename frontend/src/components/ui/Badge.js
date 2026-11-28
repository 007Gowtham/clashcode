// Small tag, e.g. EASY / MEDIUM / HARD, SOLO / TEAM, room status (clean theme colours).
const VARIANTS = {
  easy: 'bg-[#E6F8F4] text-[#22B39B]',
  medium: 'bg-[#FFF0EA] text-[#F2845F]',
  hard: 'bg-[#FDEDEF] text-[#EC4B67]',
  brand: 'bg-[#F2F6FF] text-[#2F6BED]',
  sky: 'bg-[#F2F6FF] text-[#2F6BED]',
  sun: 'bg-[#FFF6E0] text-[#C98A00]',
  success: 'bg-[#E6F8F4] text-[#22B39B]',
  warning: 'bg-[#FFF6E0] text-[#C98A00]',
  danger: 'bg-[#FDEDEF] text-[#EC4B67]',
  neutral: 'bg-[#F2F4F7] text-[#5D6375]',
};

/** Picks a sensible colour for common backend enum values. */
export function variantFor(value) {
  switch (String(value || '').toUpperCase()) {
    case 'EASY':
      return 'easy';
    case 'MEDIUM':
      return 'medium';
    case 'HARD':
      return 'hard';
    case 'SOLO':
      return 'sky';
    case 'TEAM':
      return 'medium';
    case 'WAITING':
      return 'success';
    case 'IN_PROGRESS':
      return 'warning';
    default:
      return 'neutral';
  }
}

export function Badge({ children, variant, value, className = '' }) {
  const v = variant || variantFor(value ?? children);
  return (
    <span
      className={`inline-flex items-center gap-1 h-[22px] px-2 rounded text-[11px] font-medium uppercase tracking-[0.04em] whitespace-nowrap ${
        VARIANTS[v] || VARIANTS.neutral
      } ${className}`}
    >
      {children ?? value}
    </span>
  );
}

export default Badge;
