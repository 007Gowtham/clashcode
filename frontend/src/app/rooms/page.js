'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { roomsApi } from '@/lib/api';
import { PageShell } from '@/components/arena/PageShell';

export default function RoomsRedirectPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [statusText, setStatusText] = useState('Checking active session...');
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.replace('/login?redirect=/rooms');
      return;
    }

    let isMounted = true;

    async function checkActiveRoom() {
      try {
        setStatusText('Checking active contest room...');
        const res = await roomsApi.getActive();

        if (!isMounted) return;

        if (res && res.hasActiveRoom) {
          const destination = res.roomCode || res.roomId;
          setStatusText(`Found active room (${res.roomCode || 'session'}). Redirecting...`);
          router.replace(`/rooms/${destination}`);
        } else {
          setStatusText('No active room found. Redirecting to dashboard...');
          router.replace('/dashboard');
        }
      } catch (err) {
        if (!isMounted) return;
        console.warn('Error checking active room:', err);
        // Fallback to dashboard on error
        router.replace('/dashboard');
      }
    }

    checkActiveRoom();

    return () => {
      isMounted = false;
    };
  }, [authLoading, user, router]);

  return (
    <PageShell active="rooms" title="Rooms" subtitle="Finding your room">
      <div className="h-full flex items-center justify-center p-6">
        <div className="max-w-[420px] w-full rounded-xl border border-[#E6EAF0] bg-white px-6 py-7 text-center">
          <span className="mx-auto block w-6 h-6 rounded-full border-2 border-[#D5DEF5] border-t-[#0866FF] animate-spin" />
          <h2 className="mt-4 text-[17px] font-semibold text-[#10131F]">Locating your room</h2>
          <p className="mt-1 text-[14px] text-[#6B7280]">{statusText}</p>
          {error && (
            <div className="mt-4 rounded-lg border border-[#F8DCE1] bg-[#FDF6F7] px-3 py-2 text-[13px] text-[#B4344C]">{error}</div>
          )}
          <Link
            href="/dashboard"
            className="mt-5 inline-flex h-9 px-4 items-center rounded-md bg-[#F2F6FF] text-[#2F6BED] text-[14px] font-medium hover:bg-[#E6EEFF]"
          >
            Go to dashboard
          </Link>
        </div>
      </div>
    </PageShell>
  );
}
