import GameAvatar, { isGameAvatar } from '@/components/ui/GameAvatar';

// Player avatar: the chosen built-in gaming avatar (avatarKey) when set,
// otherwise a soft initials circle (plain) or the older candy circle.
const PALETTE = ['#FFD23F', '#FF5DA2', '#2ED3A0', '#47C1FF', '#FF8A3D', '#B9A6FF', '#FFB8D6', '#9BE15D'];

// Soft pastel circle + coloured initial, used by the clean theme
const PLAIN = [
  ['#E6F8F4', '#22B39B'],
  ['#EAF1FF', '#2F6BED'],
  ['#FFF0EA', '#F2845F'],
  ['#FDEDEF', '#EC4B67'],
  ['#F1ECFF', '#7C5CE0'],
  ['#FFF6DD', '#D4940F'],
];

const SIZES = {
  xs: 'w-6 h-6 text-[10px] border-[1.5px]',
  sm: 'w-8 h-8 text-[12px] border-2',
  md: 'w-9 h-9 text-[13px] border-2',
  lg: 'w-11 h-11 text-[15px] border-2',
  xl: 'w-14 h-14 text-[19px] border-[2.5px]',
};
const BOX = { xs: 'w-6 h-6', sm: 'w-8 h-8', md: 'w-9 h-9', lg: 'w-11 h-11', xl: 'w-14 h-14' };

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function Avatar({ name = '?', avatar, size = 'md', ring = false, plain = false, className = '' }) {
  const label = (name || '?').trim();

  if (avatar && isGameAvatar(avatar)) {
    return (
      <span title={label} className={`inline-flex rounded-full shrink-0 select-none ${BOX[size] || BOX.md} ${ring ? 'ring-2 ring-white' : ''} ${className}`}>
        <GameAvatar avatar={avatar} size="100%" title={label} className="w-full h-full" />
      </span>
    );
  }

  const initials =
    label
      .split(/[\s._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase() || '?';
  const h = hash(label.toLowerCase());
  const color = PALETTE[h % PALETTE.length];
  const [plainBg, plainFg] = PLAIN[h % PLAIN.length];

  return (
    <span
      title={label}
      className={`inline-flex items-center justify-center rounded-full select-none shrink-0 ${plain ? 'border-white font-semibold' : 'border-ink font-display font-extrabold text-fg'} ${
        SIZES[size] || SIZES.md
      } ${ring ? 'ring-2 ring-white' : ''} ${className}`}
      style={plain ? { backgroundColor: plainBg, color: plainFg } : { backgroundColor: color }}
    >
      {initials}
    </span>
  );
}

export default Avatar;
