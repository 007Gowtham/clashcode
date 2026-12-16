'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Icon } from '@/components/ui/Icon';

/*
 * Landing page: long-form SaaS layout (pill nav, left-aligned hero with two cards, stats, feature
 * cards, tabbed modes, showcase, role tiers, blue CTA, footer) in blue / lime / black.
 * Every number and claim describes what ClashCode actually does; no invented customers or reviews.
 */

const BLUE = '#1D5BFF';
const LIME = '#D7FF3A';
const mono = { fontFamily: 'var(--font-mono-code), ui-monospace, monospace' };

/* ---------------- shared bits ---------------- */

function Chip({ children, dark }) {
  return (
    <span className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-[12.5px] font-semibold ${dark ? 'bg-white/10 text-white' : 'bg-[#F2F2F3] text-[#3A3A3A]'}`}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: dark ? LIME : BLUE }} />
      {children}
    </span>
  );
}

function ArrowDot({ light }) {
  return (
    <span className={`w-7 h-7 rounded-full inline-flex items-center justify-center ${light ? 'bg-[#0A0A0A] text-white' : 'bg-white text-[#0A0A0A]'}`}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
    </span>
  );
}

function Section({ id, className = '', children }) {
  return (
    <section id={id} className={`px-6 sm:px-10 py-20 sm:py-28 ${className}`}>
      <div className="max-w-[1200px] mx-auto">{children}</div>
    </section>
  );
}

/* ---------------- data ---------------- */

const TECH = [
  { label: 'Py', name: 'Python', bg: '#FFF4CC', fg: '#2B5B84' },
  { label: 'Jv', name: 'Java', bg: '#FFE7DA', fg: '#C2410C' },
  { label: 'C++', name: 'C++', bg: '#E0ECFF', fg: '#1D4ED8' },
  { label: 'JS', name: 'JavaScript', bg: '#FEF9C3', fg: '#854D0E' },
  { label: '🐳', name: 'Docker judge', bg: '#E0F2FE', fg: '#0369A1' },
  { label: 'AI', name: 'Gemini + RAG', bg: '#EDE9FE', fg: '#6D28D9' },
  { label: 'WS', name: 'Live WebSockets', bg: '#DCFCE7', fg: '#15803D' },
  { label: 'PG', name: 'Postgres + pgvector', bg: '#F1F5F9', fg: '#334155' },
];

const MODES = [
  {
    key: 'solo',
    title: 'Solo rooms',
    text: 'Host a room for 2 to 100 players, pick the problems, set the timer and share the room code.',
    points: ['Same problems for everyone', 'Live leaderboard', 'Awards like First Blood'],
  },
  {
    key: 'squads',
    title: 'Squad battles',
    text: 'Form squads of four with a squad code. Squads score as a team and climb their own standings.',
    points: ['Squad codes', 'Team scoring', 'Room chat'],
  },
  {
    key: 'practice',
    title: 'Practice problems',
    text: 'Warm up alone on the full problem set, with the same judge, verdicts and test cases as a contest.',
    points: ['Run on samples', 'Submit to hidden tests', 'Code saved per problem'],
  },
  {
    key: 'lab',
    title: 'AI question lab',
    text: 'Admins generate new problems with RAG. Outputs come from running code and are cross-checked by a brute force.',
    points: ['Grounded in your problems', 'Judge-verified outputs', 'Admin approval'],
  },
];

const RECAP = {
  headline: 'Priya takes the crown in a 30-minute sprint',
  overview:
    'Two Sum fell in the first five minutes, but Valid Parentheses held out to the final minute. Most misses were wrong answers on empty input, so check your edge cases before submitting.',
  verdicts: [['AC', 7, '#DCFCE7', '#15803D'], ['WA', 4, '#FFE4E6', '#BE123C'], ['TLE', 2, '#FEF3C7', '#B45309']],
};

const ROLES = [
  {
    name: 'Player',
    tag: 'For everyone',
    price: 'Free',
    items: ['Join rooms with a code', 'Solo or squad battles', 'Practice problem set', 'AI contest recaps', 'Code saved per problem'],
    cta: 'Start playing',
  },
  {
    name: 'Host',
    tag: 'Run your own clash',
    price: 'Free',
    items: ['Create rooms for 2–100 players', 'Pick problems and timer', 'Start or end the contest', 'Host tag in your room', 'Results stay available'],
    cta: 'Create a room',
    featured: true,
  },
  {
    name: 'Admin',
    tag: 'Curate the problem set',
    price: 'Invite',
    items: ['Problem management', 'AI question lab (RAG)', 'Judge re-validation', 'Approve before publish', 'Monitoring dashboards'],
    cta: 'Admin login',
  },
];

const STEPS = [
  { n: '01', title: 'Create or join a room', text: 'Host a room, or join one with its six-letter room code.' },
  { n: '02', title: 'Pick your side', text: 'Play solo, or form a squad of four with a squad code.' },
  { n: '03', title: 'Solve against the clock', text: 'When the host starts, everyone gets the same problems.' },
  { n: '04', title: 'Read the recap', text: 'Final standings, awards and an AI recap of how the clash went.' },
];

/* ---------------- page ---------------- */

export default function Home() {
  const { user } = useAuth();
  const [mode, setMode] = useState(MODES[0].key);
  const [step, setStep] = useState(0);
  const playHref = user ? '/dashboard' : '/login?redirect=/dashboard';
  const practiceHref = user ? '/problems' : '/login?redirect=/problems';
  const active = MODES.find((m) => m.key === mode);

  return (
    <div className="cc-landing h-full w-full overflow-y-auto bg-white text-[#0A0A0A] antialiased" style={{ fontFamily: 'var(--font-display), system-ui, sans-serif' }}>
      <style>{`
        .cc-landing h1, .cc-landing h2, .cc-landing h3 { font-family: var(--font-display), system-ui, sans-serif; }
        @keyframes cc-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-5px) } }
        .cc-float { animation: cc-float 6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .cc-float { animation: none; } }
      `}</style>

      <div>
        {/* =============== NAV (sticky, full width) =============== */}
        <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-black/[0.06]">
          <nav className="max-w-[1200px] mx-auto px-6 sm:px-10 h-[76px] flex items-center gap-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center text-white" style={{ background: BLUE }}>
                <Icon name="code" size={19} strokeWidth={2.6} />
              </span>
              <span className="text-[22px] font-bold tracking-[-0.01em]">ClashCode</span>
            </Link>
            <div className="ml-auto hidden md:flex items-center gap-1.5 text-[14px] font-semibold">
              <span className="h-9 px-4 inline-flex items-center rounded-full bg-[#0A0A0A] text-white">Home</span>
              <a href="#about" className="h-9 px-4 inline-flex items-center rounded-full bg-[#F2F2F3] hover:bg-[#E7E7E8]">About</a>
              <a href="#features" className="h-9 px-4 inline-flex items-center rounded-full bg-[#F2F2F3] hover:bg-[#E7E7E8]">Features</a>
              <a href="#modes" className="h-9 px-4 inline-flex items-center rounded-full bg-[#F2F2F3] hover:bg-[#E7E7E8]">Modes</a>
            </div>
            <Link
              href={user ? '/dashboard' : '/login'}
              className="ml-auto md:ml-2 h-9 pl-4 pr-1 inline-flex items-center gap-2 rounded-full bg-[#F2F2F3] text-[14px] font-semibold hover:bg-[#E7E7E8]"
            >
              {user ? 'Dashboard' : 'Log in'}
              <ArrowDot light />
            </Link>
          </nav>
        </header>

        {/* =============== HERO =============== */}
        <section className="relative bg-white px-6 sm:px-10 pt-6 pb-20 sm:pb-24 overflow-hidden">
          <div className="absolute -top-40 right-0 w-[700px] h-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(29,91,255,0.10),transparent)] pointer-events-none" />
          <div className="relative max-w-[1200px] mx-auto">

          {/* headline */}
          <div className="mt-12 sm:mt-16 grid lg:grid-cols-[1.25fr_1fr] gap-8 items-end">
            <h1 className="text-[44px] sm:text-[60px] lg:text-[72px] leading-[1.02] font-semibold tracking-[-0.02em]">
              Great code comes from a
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/retro-computer.svg" alt="" className="inline-block h-[0.95em] w-auto align-[-0.14em] mx-[0.14em] -rotate-[5deg]" />
              friendly clash.
            </h1>
            <div>
              <p className="text-[17px] sm:text-[18px] leading-[1.55] font-medium text-[#55585F]">
                Real-time coding battles with friends. Same problems, same clock, a real judge, and an AI recap when time runs out.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href={playHref} className="h-12 pl-6 pr-1.5 inline-flex items-center gap-3 rounded-full text-white text-[15.5px] font-semibold hover:opacity-95" style={{ background: BLUE }}>
                  Create a room <ArrowDot />
                </Link>
                <Link href={practiceHref} className="h-12 px-6 inline-flex items-center rounded-full border border-[#D4D4D8] text-[15.5px] font-semibold hover:bg-[#F7F7F8]">
                  Practice solo
                </Link>
              </div>
            </div>
          </div>

          {/* hero cards */}
          <div className="mt-12 grid lg:grid-cols-[1.25fr_1fr] gap-4">
            {/* product shot */}
            <div className="relative rounded-[18px] bg-[#0F1117] overflow-hidden min-h-[330px]">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(29,91,255,0.35),transparent_60%)]" />
              <div className="relative h-11 flex items-center gap-1.5 px-4 border-b border-white/10">
                <i className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]" /><i className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" /><i className="w-2.5 h-2.5 rounded-full bg-[#28C840]" />
                <span className="ml-3 text-[12.5px] text-white/70" style={mono}>solution.py</span>
                <span className="ml-auto text-[12px] text-[#A7F3C0]" style={mono}>● 4QDNLK · 03:12</span>
              </div>
              <pre className="relative px-5 py-4 text-[13px] leading-[21px] text-[#E5E7EB] overflow-hidden" style={mono}>
<span className="text-[#6EE7B7]"># Subarray Sum Equals K</span>{'\n'}
<span className="text-[#F0ABFC]">from</span> collections <span className="text-[#F0ABFC]">import</span> defaultdict{'\n'}
{'\n'}
n, k = <span className="text-[#93C5FD]">map</span>(int, input().split()){'\n'}
nums = list(<span className="text-[#93C5FD]">map</span>(int, input().split())){'\n'}
seen, total, count = defaultdict(int, {'{'}0: 1{'}'}), 0, 0{'\n'}
<span className="text-[#F0ABFC]">for</span> x <span className="text-[#F0ABFC]">in</span> nums:{'\n'}
{'    '}total += x{'\n'}
{'    '}count += seen[total - k]{'\n'}
{'    '}seen[total] += 1{'\n'}
<span className="text-[#93C5FD]">print</span>(count)
              </pre>
              <div className="cc-float absolute right-4 bottom-4 w-[210px] rounded-2xl bg-white p-3.5 shadow-[0_20px_40px_-12px_rgba(0,0,0,0.5)]">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-[#DCFCE7] text-[#15803D] inline-flex items-center justify-center"><Icon name="check" size={16} strokeWidth={2.6} /></span>
                  <div>
                    <div className="text-[13.5px] font-bold text-[#15803D]">Accepted</div>
                    <div className="text-[11.5px] font-medium text-[#6B6B6B]">12/12 tests · 40 ms</div>
                  </div>
                  <span className="ml-auto text-[12px] font-bold" style={{ color: BLUE }}>+200</span>
                </div>
              </div>
            </div>

            {/* built with */}
            <div className="rounded-[18px] bg-[#F5F5F6] p-6 flex flex-col">
              <h3 className="text-[20px] font-semibold">Built on a real stack</h3>
              <p className="mt-1 text-[14px] font-medium text-[#6B6B6B]">Four languages, an isolated judge, live sockets and AI grounded in your own problems.</p>
              <div className="mt-5 grid grid-cols-4 gap-3">
                {TECH.map((t) => (
                  <div key={t.name} title={t.name} className="aspect-square rounded-2xl bg-white inline-flex flex-col items-center justify-center gap-1 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                    <span className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[13px] font-bold" style={{ background: t.bg, color: t.fg }}>{t.label}</span>
                    <span className="text-[10.5px] font-semibold text-[#6B6B6B] text-center leading-tight px-1">{t.name}</span>
                  </div>
                ))}
              </div>
              <Link href={playHref} className="mt-auto pt-5">
                <span className="h-11 w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0A0A0A] text-white text-[14.5px] font-semibold hover:bg-[#262626]">
                  <Icon name="bolt" size={15} strokeWidth={2.2} /> Start a clash now
                </span>
              </Link>
            </div>
          </div>
          </div>
        </section>

        {/* =============== ABOUT =============== */}
        <Section id="about" className="bg-white border-t border-black/[0.06]">
          <Chip>About ClashCode</Chip>
          <p className="mt-6 text-[24px] sm:text-[32px] leading-[1.3] font-semibold tracking-[-0.01em] max-w-[1000px]">
            We turn practice into a game you play with friends: real problems, a real judge and a live scoreboard, with AI that{' '}
            <span className="text-[#9A9A9A]">explains how the contest went and helps admins write new problems that are actually correct.</span>
          </p>
          <div className="mt-14 grid lg:grid-cols-[1.4fr_1px_1fr] gap-10 items-end">
            {/* chart */}
            <div>
              <div className="flex items-end gap-6 sm:gap-10 h-[240px]">
                {[
                  { v: 7, label: 'Accepted', color: BLUE },
                  { v: 4, label: 'Wrong answer', color: LIME },
                  { v: 2, label: 'Time limit', color: '#0A0A0A' },
                  { v: 1, label: 'Runtime error', color: '#D4D4D8' },
                ].map((b) => (
                  <div key={b.label} className="flex-1 flex flex-col items-center justify-end h-full">
                    <span className="text-[22px] sm:text-[26px] font-semibold">{b.v}</span>
                    <span className="mt-2 w-full max-w-[110px] rounded-xl" style={{ height: `${(b.v / 7) * 170}px`, background: b.color }} />
                    <span className="mt-3 text-[12.5px] font-semibold text-[#6B6B6B] text-center">{b.label}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[12.5px] font-medium text-[#9A9A9A]">Verdicts in a sample 30-minute room, as shown in its recap.</p>
            </div>
            <span className="hidden lg:block w-px h-full bg-[#E7E7E8]" />
            <div className="space-y-8">
              <div>
                <div className="text-[52px] sm:text-[60px] leading-none font-semibold tracking-[-0.02em]">4</div>
                <div className="mt-2 text-[16px] font-medium text-[#6B6B6B]">Languages judged live</div>
              </div>
              <div>
                <div className="text-[52px] sm:text-[60px] leading-none font-semibold tracking-[-0.02em]">100</div>
                <div className="mt-2 text-[16px] font-medium text-[#6B6B6B]">Players per room, max</div>
              </div>
              <div>
                <div className="text-[52px] sm:text-[60px] leading-none font-semibold tracking-[-0.02em]">0</div>
                <div className="mt-2 text-[16px] font-medium text-[#6B6B6B]">Test outputs guessed by AI</div>
              </div>
            </div>
          </div>
        </Section>

        {/* =============== FEATURES =============== */}
        <Section id="features" className="bg-[#F7F7F8]">
          <div className="text-center">
            <Chip>Our features</Chip>
            <h2 className="mt-5 text-[34px] sm:text-[48px] leading-[1.08] font-semibold tracking-[-0.02em]">Everything you need for a great clash</h2>
          </div>
          <div className="mt-12 grid lg:grid-cols-2 gap-4">
            {/* leaderboard */}
            <div className="rounded-[20px] bg-white p-7 sm:p-8">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#0A0A0A] text-white inline-flex items-center justify-center"><Icon name="trophy" size={16} strokeWidth={2} /></span>
                <h3 className="text-[21px] font-semibold">Live leaderboard</h3>
              </div>
              <p className="mt-2 text-[15px] font-medium text-[#6B6B6B]">Scores move the moment a test passes. Ties break on time.</p>
              <div className="mt-6 rounded-2xl border border-[#EDEDEE] p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-[12px] font-semibold text-[#9A9A9A]">Your score</div>
                    <div className="mt-1 text-[26px] font-semibold">420 <span className="text-[14px] font-semibold text-[#16A34A]">+200</span></div>
                  </div>
                  <span className="h-7 px-2.5 rounded-full bg-[#FFE4E6] text-[#BE123C] text-[12px] font-bold inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#BE123C] animate-pulse" />LIVE
                  </span>
                </div>
                <svg viewBox="0 0 400 110" className="mt-3 w-full h-[110px]" aria-hidden="true">
                  <defs>
                    <linearGradient id="cc-area" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor={BLUE} stopOpacity="0.25" />
                      <stop offset="1" stopColor={BLUE} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d="M0 95 L60 95 L60 70 L150 70 L150 70 L210 70 L210 45 L300 45 L300 20 L400 20 L400 110 L0 110Z" fill="url(#cc-area)" />
                  <path d="M0 95 L60 95 L60 70 L210 70 L210 45 L300 45 L300 20 L400 20" fill="none" stroke={BLUE} strokeWidth="3" strokeLinejoin="round" />
                  {[[60, 70], [210, 45], [300, 20]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="#fff" stroke={BLUE} strokeWidth="3" />)}
                </svg>
              </div>
            </div>

            {/* AI lab */}
            <div className="rounded-[20px] p-7 sm:p-8 text-white" style={{ background: BLUE }}>
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-white/15 inline-flex items-center justify-center"><Icon name="braces" size={16} strokeWidth={2} /></span>
                <h3 className="text-[21px] font-semibold">AI question lab</h3>
              </div>
              <p className="mt-2 text-[15px] font-medium text-white/80">RAG-grounded generation. Every expected output is computed in the judge.</p>
              <div className="mt-6 rounded-2xl bg-white/10 border border-white/15 p-3 space-y-2">
                {[
                  ['Retrieve similar problems', '5 examples'],
                  ['Generate inputs + 2 solutions', '13 inputs'],
                  ['De-duplicate', 'similarity 0.83'],
                  ['Execute reference in judge', '13/13 ran'],
                ].map(([k, v]) => (
                  <div key={k} className="h-10 px-4 rounded-xl bg-white/[0.08] flex items-center justify-between text-[13.5px] font-semibold">
                    <span>{k}</span><span className="text-white/70">{v}</span>
                  </div>
                ))}
                <div className="h-10 px-4 rounded-xl flex items-center justify-between text-[13.5px] font-bold text-[#0A0A0A]" style={{ background: LIME }}>
                  <span>Cross-check with brute force</span><span>✓ 13/13 agree</span>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-8 flex justify-center">
            <Link href={playHref} className="h-11 pl-5 pr-1.5 inline-flex items-center gap-3 rounded-full bg-[#0A0A0A] text-white text-[14.5px] font-semibold hover:bg-[#262626]">
              Try it in a room <ArrowDot />
            </Link>
          </div>
        </Section>

        {/* =============== MODES (tabs) =============== */}
        <Section id="modes" className="bg-white">
          <Chip>Ways to play</Chip>
          <h2 className="mt-5 text-[34px] sm:text-[48px] leading-[1.08] font-semibold tracking-[-0.02em] max-w-[700px]">
            One arena, four ways to sharpen your code
          </h2>
          <div className="mt-12 grid lg:grid-cols-[1.1fr_1fr] gap-10 items-start">
            <div>
              <h3 className="text-[22px] font-semibold" style={{ color: BLUE }}>{active.title}</h3>
              <p className="mt-2 text-[16px] font-medium text-[#55585F] max-w-[480px]">{active.text}</p>
              <div className="mt-6 relative rounded-[20px] bg-[#0F1117] p-6 overflow-hidden min-h-[260px]">
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(215,255,58,0.18),transparent_55%)]" />
                <ul className="relative space-y-3">
                  {active.points.map((p, i) => (
                    <li key={p} className="h-12 px-4 rounded-xl bg-white/[0.06] border border-white/10 flex items-center gap-3 text-white text-[15px] font-semibold">
                      <span className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-bold text-[#0A0A0A]" style={{ background: i === 0 ? LIME : '#fff' }}>{i + 1}</span>
                      {p}
                    </li>
                  ))}
                </ul>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/retro-computer.svg" alt="" className="absolute right-5 bottom-4 h-16 w-auto -rotate-[8deg] opacity-95" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-4 text-[13px] font-semibold text-[#6B6B6B]">
                <span>{MODES.findIndex((m) => m.key === mode) + 1}/{MODES.length}</span>
                <span className="flex-1 h-1 rounded-full bg-[#EDEDEE] overflow-hidden">
                  <span className="block h-full rounded-full bg-[#0A0A0A] transition-all" style={{ width: `${((MODES.findIndex((m) => m.key === mode) + 1) / MODES.length) * 100}%` }} />
                </span>
              </div>
              <ul className="mt-5 space-y-2.5">
                {MODES.map((m) => (
                  <li key={m.key}>
                    <button
                      type="button"
                      onClick={() => setMode(m.key)}
                      className={`w-full h-14 px-5 rounded-full text-left flex items-center gap-3 text-[15.5px] font-semibold transition-colors ${m.key === mode ? 'text-white' : 'bg-[#F5F5F6] hover:bg-[#EDEDEE]'}`}
                      style={m.key === mode ? { background: BLUE } : undefined}
                    >
                      <Icon name={m.key === 'solo' ? 'user' : m.key === 'squads' ? 'users' : m.key === 'practice' ? 'code' : 'braces'} size={17} strokeWidth={2} />
                      {m.title}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-8 grid grid-cols-3 gap-4">
                {[['AC · WA · TLE', 'Exact verdicts'], ['Docker', 'Isolated judge'], ['Live', 'WebSocket updates']].map(([v, l]) => (
                  <div key={l}>
                    <div className="text-[18px] font-bold">{v}</div>
                    <div className="mt-0.5 text-[13px] font-medium text-[#8A8A8A]">{l}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Section>

        {/* =============== RECAP SHOWCASE =============== */}
        <Section className="bg-[#F7F7F8]">
          <Chip>AI contest recap</Chip>
          <h2 className="mt-5 text-[34px] sm:text-[48px] leading-[1.08] font-semibold tracking-[-0.02em]">Every clash ends with a story</h2>
          <div className="mt-10 rounded-[20px] bg-white p-7 sm:p-10 grid lg:grid-cols-[1fr_auto] gap-8 items-center">
            <div>
              <div className="text-[12.5px] font-bold tracking-[0.06em] uppercase text-[#7C3AED]">✦ Sample recap · written by AI</div>
              <p className="mt-3 text-[22px] sm:text-[28px] leading-[1.3] font-semibold">“{RECAP.headline}.”</p>
              <p className="mt-3 text-[16px] leading-[1.6] font-medium text-[#55585F] max-w-[720px]">{RECAP.overview}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                {RECAP.verdicts.map(([v, n, bg, fg]) => (
                  <span key={v} className="h-7 px-2.5 rounded-md text-[12.5px] font-bold inline-flex items-center" style={{ background: bg, color: fg }}>{v} {n}</span>
                ))}
                <span className="h-7 px-2.5 rounded-md bg-[#0A0A0A] text-white text-[12.5px] font-bold inline-flex items-center">Hardest: Valid Parentheses</span>
              </div>
            </div>
            <div className="flex lg:flex-col gap-3">
              {[['P', 'Priya', '600', '#F59E0B'], ['A', 'Arjun', '420', '#3B82F6'], ['K', 'Kavya', '300', '#EC4899']].map(([i, n, s, c], idx) => (
                <div key={n} className="flex items-center gap-3 rounded-2xl bg-[#F7F7F8] pl-2 pr-4 h-14 min-w-[180px]">
                  <span className="w-10 h-10 rounded-full text-white font-bold inline-flex items-center justify-center" style={{ background: c }}>{i}</span>
                  <span className="text-[15px] font-semibold">{idx === 0 ? '👑 ' : ''}{n}</span>
                  <span className="ml-auto text-[15px] font-bold tabular-nums">{s}</span>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* =============== ROLES (tiers) =============== */}
        <Section className="bg-white">
          <div className="text-center">
            <Chip>Roles</Chip>
            <h2 className="mt-5 text-[34px] sm:text-[48px] leading-[1.08] font-semibold tracking-[-0.02em]">Play, host or curate</h2>
            <p className="mt-3 text-[16px] font-medium text-[#6B6B6B]">ClashCode is free to play and free to host.</p>
          </div>
          <div className="mt-12 grid md:grid-cols-3 gap-4">
            {ROLES.map((r) => (
              <div key={r.name} className={`rounded-[20px] p-7 flex flex-col ${r.featured ? 'text-white md:-translate-y-2 shadow-[0_24px_48px_-20px_rgba(29,91,255,0.6)]' : 'bg-[#F7F7F8]'}`} style={r.featured ? { background: BLUE } : undefined}>
                <div className="flex items-center gap-3">
                  <span className={`w-10 h-10 rounded-xl inline-flex items-center justify-center ${r.featured ? 'bg-white/15' : 'bg-[#0A0A0A] text-white'}`}>
                    <Icon name={r.name === 'Player' ? 'user' : r.name === 'Host' ? 'users' : 'shield'} size={18} strokeWidth={2} />
                  </span>
                  <div>
                    <div className="text-[18px] font-semibold">{r.name}</div>
                    <div className={`text-[13px] font-medium ${r.featured ? 'text-white/75' : 'text-[#8A8A8A]'}`}>{r.tag}</div>
                  </div>
                </div>
                <div className="mt-6 text-[44px] leading-none font-semibold tracking-[-0.02em]">{r.price}</div>
                <ul className="mt-6 space-y-2.5 flex-1">
                  {r.items.map((it) => (
                    <li key={it} className="flex items-center gap-2.5 text-[14.5px] font-medium">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: r.featured ? LIME : BLUE }} />
                      {it}
                    </li>
                  ))}
                </ul>
                <Link
                  href={r.name === 'Admin' ? '/login?redirect=/admin/ai' : playHref}
                  className={`mt-8 h-11 inline-flex items-center justify-center rounded-full text-[14.5px] font-semibold ${r.featured ? 'text-[#0A0A0A] hover:opacity-90' : 'bg-[#0A0A0A] text-white hover:bg-[#262626]'}`}
                  style={r.featured ? { background: LIME } : undefined}
                >
                  {r.cta}
                </Link>
              </div>
            ))}
          </div>
        </Section>

        {/* =============== HOW IT WORKS =============== */}
        <Section className="bg-[#F7F7F8]">
          <div className="grid lg:grid-cols-[1fr_1.2fr] gap-10 items-center">
            <div>
              <Chip>How it works</Chip>
              <h2 className="mt-5 text-[34px] sm:text-[48px] leading-[1.08] font-semibold tracking-[-0.02em]">From lobby to leaderboard in four steps</h2>
              <div className="mt-8 flex items-center gap-4">
                <button type="button" aria-label="Previous step" onClick={() => setStep((s) => (s + STEPS.length - 1) % STEPS.length)} className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white inline-flex items-center justify-center rotate-180 hover:bg-[#262626]"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg></button>
                <span className="flex-1 max-w-[200px] h-1 rounded-full bg-[#E4E4E7] overflow-hidden">
                  <span className="block h-full rounded-full bg-[#0A0A0A] transition-all" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
                </span>
                <span className="text-[13px] font-semibold text-[#6B6B6B]">{step + 1}/{STEPS.length}</span>
                <button type="button" aria-label="Next step" onClick={() => setStep((s) => (s + 1) % STEPS.length)} className="w-10 h-10 rounded-full bg-[#0A0A0A] text-white inline-flex items-center justify-center hover:bg-[#262626]"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg></button>
              </div>
            </div>
            <div className="rounded-[20px] bg-white p-8 sm:p-10 min-h-[260px] flex flex-col">
              <span className="text-[64px] leading-none font-semibold" style={{ color: BLUE }}>{STEPS[step].n}</span>
              <h3 className="mt-6 text-[26px] font-semibold">{STEPS[step].title}</h3>
              <p className="mt-2 text-[16px] font-medium text-[#55585F]">{STEPS[step].text}</p>
              <div className="mt-auto pt-6 flex gap-1.5">
                {STEPS.map((s, i) => (
                  <button key={s.n} type="button" aria-label={`Step ${i + 1}`} onClick={() => setStep(i)} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-8 bg-[#0A0A0A]' : 'w-3 bg-[#D4D4D8]'}`} />
                ))}
              </div>
            </div>
          </div>
        </Section>

        {/* =============== CTA =============== */}
        <section className="relative px-6 sm:px-10 py-20 sm:py-28 text-white overflow-hidden" style={{ background: BLUE }}>
          <div className="absolute -right-24 -top-24 w-[420px] h-[420px] rounded-full bg-[radial-gradient(closest-side,rgba(215,255,58,0.35),transparent)]" />
          <div className="relative max-w-[1200px] mx-auto grid lg:grid-cols-[1.4fr_1fr] gap-8 items-center">
            <div>
              <h2 className="text-[36px] sm:text-[54px] leading-[1.04] font-semibold tracking-[-0.02em]">Ready for your first clash?</h2>
              <p className="mt-4 text-[17px] font-medium text-white/80 max-w-[520px]">Grab a friend, open a room and let the judge decide. It takes less than a minute.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={playHref} className="h-12 pl-6 pr-1.5 inline-flex items-center gap-3 rounded-full bg-white text-[#0A0A0A] text-[15.5px] font-semibold hover:bg-[#F1F5FF]">
                  Create a room <ArrowDot light />
                </Link>
                <Link href={practiceHref} className="h-12 px-6 inline-flex items-center rounded-full border border-white/40 text-[15.5px] font-semibold hover:bg-white/10">Practice solo</Link>
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/retro-computer.svg" alt="" className="hidden lg:block justify-self-center h-44 w-auto -rotate-[8deg] drop-shadow-2xl" />
          </div>
        </section>

        {/* =============== FOOTER =============== */}
        <footer className="bg-white px-6 sm:px-10 py-14">
          <div className="max-w-[1200px] mx-auto">
          <div className="grid sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr] gap-10">
            <div>
              <span className="inline-flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center text-white" style={{ background: BLUE }}><Icon name="code" size={19} strokeWidth={2.6} /></span>
                <span className="text-[22px] font-bold">ClashCode</span>
              </span>
              <p className="mt-4 text-[14.5px] font-medium text-[#6B6B6B] max-w-[300px]">Real-time coding battles with friends, a real judge and AI that explains every clash.</p>
            </div>
            {[
              ['Play', [['Practice', practiceHref], ['Rooms', playHref], ['Dashboard', playHref]]],
              ['Features', [['Live rooms', '#modes'], ['AI recap', '#features'], ['AI question lab', '#features']]],
              ['Account', [['Log in', '/login'], ['Register', '/register'], ['Forgot password', '/forgot-password']]],
            ].map(([title, links]) => (
              <div key={title}>
                <div className="text-[14px] font-bold">{title}</div>
                <ul className="mt-4 space-y-2.5 text-[14.5px] font-medium text-[#6B6B6B]">
                  {links.map(([label, href]) => (
                    <li key={label}><Link href={href} className="hover:text-[#0A0A0A]">{label}</Link></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-12 pt-6 border-t border-[#EDEDEE] flex flex-wrap justify-between gap-3 text-[13px] font-medium text-[#9A9A9A]">
            <span>© ClashCode</span>
            <span>Code. Clash. Celebrate.</span>
          </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
