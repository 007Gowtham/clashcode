'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { roomsApi } from '@/lib/api';

/** Finished contests the player took part in, linking to each room's results and AI recap. */
export function RecentContests() {
  const [items, setItems] = useState(null);

  useEffect(() => {
    let alive = true;
    roomsApi.history().then((d) => alive && setItems(d || [])).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, []);

  if (!items || items.length === 0) return null;
  return (
    <section>
      <h3 className="mb-3 font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">Recent contests</h3>
      <ul className="rounded-xl border border-[#E6EAF0] bg-white divide-y divide-[#EEF1F5] overflow-hidden">
        {items.map((c) => (
          <li key={c.roomId}>
            <Link href={`/rooms/${c.roomId}`} className="flex items-center gap-3 px-4 py-3 hover:bg-[#FAFBFD]">
              <div className="flex-1 min-w-0">
                <div className="text-[14.5px] font-medium text-[#10131F] truncate">{c.roomName || 'Contest'}</div>
                <div className="text-[12.5px] text-[#9AA0AE]">
                  {c.mode === 'TEAM' ? 'Squads' : 'Solo'}
                  {c.endedAt && ` · ${new Date(c.endedAt).toLocaleDateString()}`}
                </div>
              </div>
              <span className="text-[12.5px] font-medium text-[#2F6BED] whitespace-nowrap">
                {c.recapStatus === 'DONE' ? '✦ Recap' : 'Results'} →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
