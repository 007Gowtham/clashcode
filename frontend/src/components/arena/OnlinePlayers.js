'use client';

import { useEffect, useState } from 'react';
import { chatApi } from '@/lib/api';
import { createStompClient } from '@/lib/stomp';
import { Avatar } from '@/components/ui/Avatar';

const FALLBACK_REFRESH_MS = 30000;

/**
 * "Online players": the full list is fetched whenever the socket (re)connects, then kept live by
 * /topic/presence.online, which the server broadcasts to everyone on every online/offline change.
 */
export default function OnlinePlayers({ me }) {
  const [players, setPlayers] = useState(null);

  useEffect(() => {
    let alive = true;
    const apply = (rows) => alive && setPlayers(Array.isArray(rows) ? rows : []);
    const load = () => chatApi.online().then(apply).catch(() => alive && setPlayers((p) => p ?? []));

    load();
    const client = createStompClient({
      onConnect: () => {
        // This connection is now registered as online: fetch the full list, then follow live changes
        load();
        client.subscribe('/topic/presence.online', (message) => {
          try {
            apply(JSON.parse(message.body));
          } catch {
            load();
          }
        });
      },
    });
    client?.activate();
    const id = setInterval(load, FALLBACK_REFRESH_MS);  // safety net only
    return () => {
      alive = false;
      clearInterval(id);
      client?.deactivate();
    };
  }, []);

  return (
    <section>
      <h3 className="mb-4 font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">
        Online players {players && players.length > 0 && <span className="ml-1 font-medium text-[#9AA0AE] normal-case tracking-normal">{players.length}</span>}
      </h3>

      {players === null ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3.5 animate-pulse">
              <span className="w-9 h-9 rounded-full bg-[#F2F4F7]" />
              <span className="h-3 w-28 rounded bg-[#F2F4F7]" />
            </div>
          ))}
        </div>
      ) : players.length === 0 ? (
        <p className="text-[14px] text-[#9AA0AE]">Nobody else is online right now.</p>
      ) : (
        <ul className="space-y-4">
          {players.map((p) => (
            <li key={p.userId} className="flex items-center gap-3.5">
              <span className="relative shrink-0">
                <Avatar name={p.displayName || p.username} avatar={p.avatarKey} size="md" plain />
                <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-[#22C55E] ring-2 ring-white" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-heading text-[14.5px] font-semibold text-[#10131F] truncate">{p.displayName || p.username}</span>
                  {me && p.userId === me.id && (
                    <span className="h-5 px-1.5 inline-flex items-center rounded border border-[#E4E7EC] bg-[#F9FAFB] text-[11px] font-medium uppercase text-[#5D6375]">You</span>
                  )}
                </div>
                <div className="text-[13px] text-[#9AA0AE]">Online</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
