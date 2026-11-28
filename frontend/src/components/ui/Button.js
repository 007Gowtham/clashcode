'use client';

const SIZES = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-md',
  md: 'h-9 px-4 text-[14px] gap-2 rounded-md',
  lg: 'h-11 px-5 text-[15px] gap-2 rounded-lg',
};

// Clean theme: solid blue primary, soft blue secondary actions, quiet ghost and red danger.
const VARIANTS = {
  primary: 'bg-[#0866FF] text-white hover:bg-[#0657D9]',
  secondary: 'bg-white text-[#3F4452] border border-[#E4E7EC] hover:bg-[#F6F7F9]',
  soft: 'bg-[#F2F6FF] text-[#2F6BED] hover:bg-[#E6EEFF]',
  mint: 'bg-[#22B39B] text-white hover:bg-[#1C9C87]',
  pink: 'bg-[#EC4B67] text-white hover:bg-[#D93E59]',
  ghost: 'bg-transparent text-[#5D6375] hover:bg-[#F6F7F9] hover:text-[#10131F]',
  danger: 'bg-white text-[#EC4B67] border border-[#F8DCE1] hover:bg-[#FDEDEF]',
};

export function Button({
  variant = 'primary', // primary | secondary | soft | mint | pink | ghost | danger
  size = 'md', // sm | md | lg
  disabled = false,
  onClick,
  type = 'button',
  children,
  className = '',
  ...props
}) {
  const base =
    'inline-flex items-center justify-center font-medium leading-none whitespace-nowrap select-none cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF]/40 disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`${base} ${SIZES[size] || SIZES.md} ${VARIANTS[variant] || VARIANTS.primary} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export default Button;
