'use client';

import { fireCelebration } from '@/components/ui/Confetti';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Icon } from '@/components/ui/Icon';
import ProfileEditor from '@/components/arena/ProfileEditor';

/** First-time setup after registering: pick a gaming avatar and a nickname. */
export default function WelcomePage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) router.replace('/login?redirect=/welcome');
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="ws-font h-full w-full flex items-center justify-center bg-[#F7F8FA]">
        <span className="w-6 h-6 rounded-full border-2 border-[#D5DEF5] border-t-[#0866FF] animate-spin" />
      </div>
    );
  }

  return (
    <div className="ws-font h-full w-full overflow-y-auto bg-[#F7F8FA] text-[#10131F]">
      <div className="min-h-full flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-[640px] rounded-2xl border border-[#E6EAF0] bg-white px-6 py-8 sm:px-10 sm:py-10 shadow-[0_20px_48px_rgba(16,19,31,0.08)]">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#0866FF] text-white inline-flex items-center justify-center">
              <Icon name="code" size={17} strokeWidth={2.5} />
            </span>
            <span className="font-heading text-[18px] font-bold tracking-[-0.01em]">ClashCode</span>
          </div>

          <h1 className="mt-7 text-[30px] leading-tight font-extrabold tracking-[-0.03em] text-[#0B0D14]">
            Choose your <span className="text-[#0866FF]">player look</span>
          </h1>
          <p className="mt-2 text-[15.5px] text-[#6B7280]">
            Pick an avatar and a nickname. Everyone in chat, rooms and contests will see them.
          </p>

          <div className="mt-8">
            <ProfileEditor submitLabel="Enter ClashCode" onSaved={() => {
                fireCelebration();
                router.replace('/dashboard');
              }} />
          </div>

          <p className="mt-5 text-center text-[13px] text-[#9AA0AE]">You can change these later from your profile on the dashboard.</p>
        </div>
      </div>
    </div>
  );
}
