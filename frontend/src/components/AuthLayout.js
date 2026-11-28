'use client';

import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { Avatar } from '@/components/ui/Avatar';
import { Sticker } from '@/components/fun/Sticker';

const STANDINGS = [
  { name: 'Priya K', score: 600, avatar: 'blaze' },
  { name: 'Arjun', score: 420, avatar: 'violet' },
  { name: 'Kavya R', score: 300, avatar: 'frost' },
];

const SQUAD = ['striker', 'nova', 'shade', 'blaze'];

/* Right panel of the auth screen: dashboard-style cards with stickers (illustration only). */
function SidePanel() {
  return (
    <div className="relative hidden md:flex flex-col justify-center gap-4 overflow-hidden bg-[#F7F9FC] px-10 py-10 border-l border-[#EEF1F5]">
      {/* Hero card — same style as the dashboard's Practice card */}
      <section className="relative overflow-hidden rounded-2xl bg-[#F3F7FF] px-7 py-7">
        <span className="pointer-events-none absolute -right-12 -top-14 w-48 h-48 rounded-full bg-white/60" />
        <span className="pointer-events-none absolute right-24 -bottom-16 w-32 h-32 rounded-full bg-white/40" />
        <span className="pointer-events-none absolute right-3 top-3" aria-hidden="true">
          <Sticker name="rocket" size={124} tilt={10} animate="float" />
        </span>
        <h2 className="relative text-[32px] leading-[1.08] font-extrabold tracking-[-0.03em] text-[#0B0D14] max-w-[230px]">
          Code. <span className="text-[#0866FF]">Clash.</span>
          <br />
          Celebrate.
        </h2>
        <p className="relative mt-3 text-[14.5px] leading-relaxed text-[#6B7280] max-w-[250px]">
          Create a room, share the code with friends and race through the same problems against the clock.
        </p>
      </section>

      <div className="grid grid-cols-[1.25fr_1fr] gap-4">
        {/* Leaderboard card with trophy sticker */}
        <section className="relative overflow-hidden rounded-2xl border border-[#E6EAF0] bg-white px-5 py-5 shadow-[0_8px_24px_rgba(8,102,255,0.06)]">
          <span className="pointer-events-none absolute -right-3 -top-3" aria-hidden="true">
            <Sticker name="trophy" size={64} tilt={-10} />
          </span>
          <div className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">Leaderboard</div>
          <ul className="mt-3 space-y-2.5">
            {STANDINGS.map((row, i) => (
              <li key={row.name} className="flex items-center gap-2.5">
                <span
                  className={`w-5 h-5 rounded-full text-[11px] font-semibold inline-flex items-center justify-center ${
                    i === 0 ? 'bg-[#FFF6E0] text-[#C98A00]' : i === 1 ? 'bg-[#F2F4F7] text-[#5D6375]' : 'bg-[#FFF0EA] text-[#D97F3F]'
                  }`}
                >
                  {i + 1}
                </span>
                <Avatar name={row.name} avatar={row.avatar} size="sm" plain />
                <span className="flex-1 font-heading text-[14px] font-semibold text-[#10131F] truncate">{row.name}</span>
                <span className="text-[13.5px] font-semibold text-[#10131F] tabular-nums">{row.score}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Squad card with avatar stack + party sticker */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#F5F3FF] to-[#EEF4FF] px-5 py-5">
          <span className="pointer-events-none absolute -right-4 -bottom-4" aria-hidden="true">
            <Sticker name="party" size={70} tilt={12} />
          </span>
          <div className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#6366F1]">Squad up</div>
          <p className="mt-1.5 font-heading text-[16px] font-bold leading-snug tracking-[-0.01em] text-[#10131F]">Pick your avatar &amp; clash with friends</p>
          <div className="mt-4 flex -space-x-2.5">
            {SQUAD.map((key) => (
              <Avatar key={key} name={key} avatar={key} size="md" className="ring-[3px] ring-white" />
            ))}
          </div>
        </section>
      </div>

      {/* Live strip */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E6EAF0] bg-white px-5 py-4 flex items-center gap-4">
        <span className="shrink-0" aria-hidden="true">
          <Sticker name="bolt" size={46} tilt={-8} />
        </span>
        <div className="min-w-0">
          <div className="font-heading text-[15px] font-bold text-[#10131F]">Real-time contests</div>
          <p className="text-[13.5px] text-[#6B7280]">Run code, submit, and watch the leaderboard update live.</p>
        </div>
        <span className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#22B39B] shrink-0">
          <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse" />
          Live
        </span>
      </section>
    </div>
  );
}

/**
 * Two-panel auth screen: form on the left, soft blue panel on the right.
 * `sticker` is accepted for older callers but no longer drawn.
 */
export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="ws-font h-full w-full overflow-y-auto bg-[#F7F8FA]">
      <div className="min-h-full flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-[1040px] grid md:grid-cols-2 bg-white rounded-2xl border border-[#E6EAF0] shadow-[0_20px_48px_rgba(16,19,31,0.08)] overflow-hidden">
          {/* Form side */}
          <div className="flex flex-col px-6 py-8 sm:px-12 sm:py-10">
            <Link href="/" className="inline-flex items-center gap-2.5 self-start">
              <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white inline-flex items-center justify-center">
                <Icon name="code" size={17} strokeWidth={2.5} />
              </span>
              <span className="text-[19px] font-semibold tracking-[-0.01em] text-[#10131F]">ClashCode</span>
            </Link>

            <div className="flex-1 flex flex-col justify-center py-10">
              <div className="w-full max-w-[380px]">
                <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[#0B0D14]">{title}</h1>
                {subtitle && <p className="mt-2 text-[15px] text-[#6B7280]">{subtitle}</p>}
                <div className="mt-7">{children}</div>
              </div>
            </div>

            {footer && <div className="text-[14px] text-[#6B7280]">{footer}</div>}
          </div>

          <SidePanel />
        </div>
      </div>
    </div>
  );
}

/** Inline status message for auth forms. */
export function FormAlert({ tone = 'error', children }) {
  const styles =
    tone === 'success'
      ? 'border-[#D3F1E9] bg-[#F2FBF8] text-[#1E7F6E]'
      : tone === 'info'
        ? 'border-[#D5DEF5] bg-[#F7FAFF] text-[#2F6BED]'
        : 'border-[#F8DCE1] bg-[#FDF6F7] text-[#B4344C]';
  const icon = tone === 'success' ? 'check' : 'alert';
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[13.5px] ${styles}`} role="alert">
      <Icon name={icon} size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
      <span className="leading-snug">{children}</span>
    </div>
  );
}

export default AuthLayout;
