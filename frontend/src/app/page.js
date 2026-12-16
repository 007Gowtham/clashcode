'use client';

import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { Icon } from '@/components/ui/Icon';

const STEPS = [
  { title: 'Create or join a room', text: 'Host a room, or join one with its room code.' },
  { title: 'Pick your side', text: 'Play solo, or form a squad of four with a squad code.' },
  { title: 'Solve against the clock', text: 'When the host starts, everyone gets the same problems.' },
  { title: 'Climb the leaderboard', text: 'Passing test cases earn points. The highest score wins.' },
];

export default function Home() {
  const { user } = useAuth();

  return (
    <div className="ws-font h-full w-full overflow-y-auto bg-white text-[#10131F]">
      <header className="h-16 border-b border-[#EEF1F5] px-6 flex items-center justify-between">
        <span className="inline-flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white inline-flex items-center justify-center">
            <Icon name="code" size={17} strokeWidth={2.5} />
          </span>
          <span className="text-[19px] font-semibold tracking-[-0.01em]">ClashCode</span>
        </span>
        <Link
          href={user ? '/dashboard' : '/login'}
          className="h-9 px-4 inline-flex items-center rounded-md bg-[#0866FF] text-white text-[14px] font-medium hover:bg-[#0657D9]"
        >
          {user ? 'Open dashboard' : 'Sign in'}
        </Link>
      </header>

      <main className="max-w-[1000px] mx-auto px-6 py-16">
        <section className="max-w-[640px]">
          <h1 className="text-[44px] leading-[1.08] font-semibold tracking-[-0.025em] text-[#0B0D14]">
            Code battles with <span className="text-[#0866FF]">friends</span>.
          </h1>
          <p className="mt-4 text-[17px] leading-relaxed text-[#6B7280]">
            A real-time multiplayer coding platform. Battle solo or in a squad, solve problems against the clock and earn
            points as test cases pass.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={user ? '/dashboard' : '/login'}
              className="h-11 px-5 inline-flex items-center rounded-lg bg-[#0866FF] text-white text-[15px] font-medium hover:bg-[#0657D9]"
            >
              {user ? 'Go to dashboard' : 'Sign in to play'}
            </Link>
            <Link
              href="/problems"
              className="h-11 px-5 inline-flex items-center rounded-lg bg-[#F2F6FF] text-[#2F6BED] text-[15px] font-medium hover:bg-[#E6EEFF]"
            >
              Browse problems
            </Link>
          </div>
        </section>

        <section className="mt-16">
          <h2 className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">How it works</h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-2">
            {STEPS.map((step, i) => (
              <li key={step.title} className="rounded-xl border border-[#E6EAF0] px-5 py-4 flex gap-4">
                <span className="w-8 h-8 shrink-0 rounded-full bg-[#F2F6FF] text-[#2F6BED] text-[14px] font-semibold inline-flex items-center justify-center">
                  {i + 1}
                </span>
                <div>
                  <div className="font-heading text-[16px] font-bold tracking-[-0.01em] text-[#10131F]">{step.title}</div>
                  <p className="mt-0.5 text-[14px] text-[#6B7280]">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </div>
  );
}
