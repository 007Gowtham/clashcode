'use client';

import { useEffect, useRef, useState } from 'react';
import { chatApi } from '@/lib/api';
import { createStompClient, sendGlobalChat, sendRoomChat, subscribeToGlobalChat, subscribeToRoomChat } from '@/lib/stomp';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';

const MAX_LENGTH = 500;
const EMOJIS = ['👋', '😀', '😂', '🔥', '🚀', '🎉', '👍', '🤝', '💡', '🧠', '😅', '🏆'];

function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

function timeLabel(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Chat panel styled like the reference "Channels" screen.
 * Global dashboard chat by default; pass roomId for a room's lobby chat (members only).
 */
// The Host tag shows only in a room's own chat; global chat shows no role tags.
export default function GlobalChat({ user, roomId = null, hostId = null, title = 'Global chat', subtitle = 'Talk with every clasher on ClashCode' }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [draft, setDraft] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [error, setError] = useState('');
  const clientRef = useRef(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  const addMessage = (m) => setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));

  // History + live updates
  useEffect(() => {
    let cancelled = false;
    (roomId ? chatApi.roomRecent(roomId, 50) : chatApi.recent(50))
      .then((rows) => {
        if (!cancelled) setMessages(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setError('Couldn’t load the chat history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const client = createStompClient({
      onConnect: () => {
        setConnected(true);
        if (roomId) subscribeToRoomChat(client, roomId, addMessage);
        else subscribeToGlobalChat(client, addMessage);
      },
      onDisconnect: () => setConnected(false),
    });
    if (client) {
      client.onWebSocketClose = () => setConnected(false);
      client.activate();
      clientRef.current = client;
    }
    return () => {
      cancelled = true;
      if (client) client.deactivate();
    };
  }, [roomId]);

  // Keep the newest message in view
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const send = async (e) => {
    e?.preventDefault();
    const content = draft.trim();
    if (!content) return;
    setError('');
    setDraft('');
    setEmojiOpen(false);
    const sent = roomId ? sendRoomChat(clientRef.current, roomId, content) : sendGlobalChat(clientRef.current, content);
    if (sent) return;
    try {
      const saved = await (roomId ? chatApi.roomPost(roomId, content) : chatApi.post(content)); // socket down: fall back to REST
      if (saved) addMessage(saved);
    } catch {
      setDraft(content);
      setError('Message not sent. Check your connection and try again.');
    }
  };

  // Rows with day separators. Consecutive messages from the same sender (within 5 min)
  // are grouped, so the name and avatar show only on the first one, like WhatsApp/Discord.
  const GROUP_WINDOW_MS = 5 * 60 * 1000;
  const rows = [];
  let lastDay = null;
  let prev = null;
  messages.forEach((m) => {
    const day = dayLabel(m.createdAt);
    if (day !== lastDay) {
      rows.push({ kind: 'day', key: `day-${day}-${m.id}`, label: day });
      lastDay = day;
      prev = null;
    }
    const grouped =
      prev && prev.userId === m.userId && new Date(m.createdAt) - new Date(prev.createdAt) < GROUP_WINDOW_MS;
    rows.push({ kind: 'msg', key: m.id, m, mine: Boolean(user && m.userId === user.id), first: !grouped });
    prev = m;
  });

  return (
    <div className="flex-1 min-w-0 flex flex-col">
      <div className="h-12 shrink-0 border-b border-[#EEF1F5] px-6 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-3 min-w-0">
          <span className="font-heading text-[17px] font-bold tracking-[-0.01em] text-[#10131F] whitespace-nowrap">
            <span className="mr-1.5">#</span>
            {title}
          </span>
          <span className="hidden sm:inline text-[13px] text-[#6B7280] truncate">{subtitle}</span>
        </div>
        <span className="inline-flex items-center gap-2 text-[13px] text-[#6B7280] whitespace-nowrap">
          <span className={`w-2 h-2 rounded-full ${connected ? 'bg-[#22C55E]' : 'bg-[#D1D5DB]'}`} />
          {connected ? 'Live' : 'Connecting…'}
        </span>
      </div>

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto question-scrollbar">
        {loading ? (
          <div className="px-6 py-6 space-y-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-4 animate-pulse">
                <span className="w-9 h-9 rounded-full bg-[#F2F4F7]" />
                <div className="flex-1 space-y-2 pt-1">
                  <div className="h-3 w-40 rounded bg-[#F2F4F7]" />
                  <div className="h-3 w-3/4 rounded bg-[#F2F4F7]" />
                </div>
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-16">
            <p className="text-[19px] font-bold tracking-[-0.015em] text-[#10131F]">No messages yet</p>
            <p className="mt-1.5 text-[14.5px] text-[#6B7280]">{roomId ? 'Say hi to everyone in this room.' : 'Say hi and find people to clash with.'}</p>
          </div>
        ) : (
          <ul className="py-3">
            {rows.map((row) =>
              row.kind === 'day' ? (
                <li key={row.key} className="relative flex items-center justify-center py-3">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-[#EEF1F5]" />
                  <span className="relative bg-white px-3 text-[13px] font-medium text-[#3F4452]">{row.label}</span>
                </li>
              ) : row.mine ? (
                // Own message: right side, blue bubble, no avatar
                <li key={row.key} className={`px-6 flex justify-end ${row.first ? 'pt-3' : 'pt-1'}`}>
                  <div className="max-w-[75%] flex flex-col items-end">
                    <p className="rounded-2xl rounded-br-md bg-[#0866FF] px-3.5 py-2 text-[15px] leading-[1.5] text-white whitespace-pre-wrap break-words">
                      {row.m.content}
                    </p>
                    <span className="mt-0.5 mr-1 text-[11.5px] text-[#A3A7B1]">{timeLabel(row.m.createdAt)}</span>
                  </div>
                </li>
              ) : (
                // Others' messages: left side, grey bubble, avatar + name on the first of a group
                <li key={row.key} className={`px-6 flex items-start gap-2.5 ${row.first ? 'pt-3' : 'pt-1'}`}>
                  {row.first ? (
                    <Avatar name={row.m.displayName || row.m.username} avatar={row.m.avatarKey} size="md" plain className="mt-5 shrink-0" />
                  ) : (
                    <span className="w-9 shrink-0" aria-hidden="true" />
                  )}
                  <div className="max-w-[75%] min-w-0 flex flex-col items-start">
                    {row.first && (
                      <div className="mb-1 ml-1 flex items-center gap-2 min-w-0">
                        <span className="font-heading text-[13px] font-bold text-[#10131F] truncate">{row.m.displayName || row.m.username}</span>
                        {roomId && hostId && row.m.userId === hostId && (
                          <span className="h-5 px-1.5 inline-flex items-center gap-1 rounded bg-[#FFF6E0] text-[11px] font-medium uppercase text-[#C98A00]">
                            <Icon name="bolt" size={10} strokeWidth={2} />
                            Host
                          </span>
                        )}
                      </div>
                    )}
                    <p className="rounded-2xl rounded-bl-md bg-[#F2F4F7] px-3.5 py-2 text-[15px] leading-[1.5] text-[#10131F] whitespace-pre-wrap break-words">
                      {row.m.content}
                    </p>
                    <span className="mt-0.5 ml-1 text-[11.5px] text-[#A3A7B1]">{timeLabel(row.m.createdAt)}</span>
                  </div>
                </li>
              )
            )}
          </ul>
        )}
      </div>

      {/* Composer */}
      <form onSubmit={send} className="shrink-0 px-6 pt-2 pb-5 space-y-1.5">
        <div className="relative h-12 rounded-lg border border-[#E4E7EC] bg-white flex items-center pl-4 pr-1.5 gap-2 focus-within:border-[#0866FF] transition-colors">
          <input
            ref={inputRef}
            aria-label="Write a message"
            placeholder="Write a message"
            maxLength={MAX_LENGTH}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-[#10131F] placeholder:text-[#A3A7B1]"
          />
          {draft.length > MAX_LENGTH - 80 && (
            <span className="text-[12px] text-[#A3A7B1] tabular-nums">{MAX_LENGTH - draft.length}</span>
          )}
          <button
            type="button"
            onClick={() => setEmojiOpen((v) => !v)}
            aria-label="Add emoji"
            className={`w-8 h-8 inline-flex items-center justify-center rounded-md cursor-pointer ${emojiOpen ? 'text-[#0866FF] bg-[#F2F6FF]' : 'text-[#9AA0AE] hover:text-[#5D6375]'}`}
          >
            <Icon name="smile" size={19} strokeWidth={1.5} />
          </button>
          <span className="w-px h-6 bg-[#E4E7EC]" />
          <button
            type="submit"
            aria-label="Send message"
            disabled={!draft.trim()}
            className="w-9 h-9 shrink-0 rounded-full bg-[#0866FF] text-white inline-flex items-center justify-center shadow-[0_2px_6px_rgba(8,102,255,0.3)] hover:bg-[#0657D9] disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer"
          >
            <Icon name="send" size={16} strokeWidth={2} />
          </button>

          {emojiOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setEmojiOpen(false)} />
              <div className="absolute right-12 bottom-14 z-40 grid grid-cols-6 gap-1 rounded-xl border border-[#E4E7EC] bg-white p-2 shadow-[0_12px_32px_rgba(16,19,31,0.12)]">
                {EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setDraft((d) => (d + em).slice(0, MAX_LENGTH));
                      inputRef.current?.focus();
                    }}
                    className="w-9 h-9 rounded-md text-[20px] hover:bg-[#F6F7F9] cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        {error && <p className="text-[13px] text-[#EC4B67]">{error}</p>}
      </form>
    </div>
  );
}
