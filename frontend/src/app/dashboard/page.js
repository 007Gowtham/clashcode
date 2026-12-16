'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { roomsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { Sticker } from '@/components/fun/Sticker';
import { useToast } from '@/components/fun/Toaster';
import { IconRail } from '@/components/arena/IconRail';
import GlobalChat from '@/components/arena/GlobalChat';
import OnlinePlayers from '@/components/arena/OnlinePlayers';
import { RecentContests } from '@/components/arena/RecentContests';
import ProfileMenu from '@/components/arena/ProfileMenu';
import { ResizeHandle } from '@/components/EditorChrome';
import { pick, pickStable, fill, GREETINGS, EMPTY_ROOMS } from '@/lib/funCopy';

/* ---------- helpers ---------- */

// Extract active room code from errors like "You already have an active room (4QDNLK)..."
const extractRoomCode = (msg) => {
  if (!msg) return null;
  const match = msg.match(/active room \(([A-Z0-9_-]+)\)/i);
  return match ? match[1] : null;
};

function timeAgo(iso) {
  if (!iso) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const DURATION_PRESETS = [
  { m: 15, label: 'Blitz' },
  { m: 30, label: 'Classic' },
  { m: 45, label: 'Long' },
  { m: 60, label: 'Marathon' },
  { m: 90, label: 'Boss fight' },
];

const HOW_TO_PLAY = [
  { sticker: 'rocket', title: 'Host or hop in', text: 'Open a room or join a friend’s with their secret code.' },
  { sticker: 'heart', title: 'Squad up', text: 'Team mode? Grab 3 friends — every squad needs exactly 4.' },
  { sticker: 'clock', title: 'Beat the clock', text: 'Everyone gets the same problems when the host hits start.' },
  { sticker: 'trophy', title: 'Climb the board', text: 'Every passing test earns points. Highest score takes the crown.' },
];

/* ---------- small building blocks ---------- */

/** Error box that offers Rejoin / Leave when the backend says the user is already in a room. */
function RoomConflictAlert({ message, leaving, onRejoin, onLeave }) {
  const code = extractRoomCode(message);
  return (
    <div className="rounded-lg border border-[#F8DCE1] bg-[#FDF6F7] px-3.5 py-3 text-[13.5px] text-[#B4344C] space-y-2.5">
      <div className="flex items-start gap-2">
        <Icon name="alert" size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
        <span className="leading-snug">{message}</span>
      </div>
      {code && (
        <div className="flex flex-wrap items-center gap-2 pl-6">
          <button
            type="button"
            onClick={() => onRejoin(code)}
            className="h-8 px-3 rounded-md bg-[#0866FF] text-white text-[13px] font-medium hover:bg-[#0657D9] cursor-pointer"
          >
            Back to {code}
          </button>
          <button
            type="button"
            disabled={leaving}
            onClick={() => onLeave(code)}
            className="h-8 px-3 rounded-md text-[13px] font-medium text-[#5D6375] hover:bg-white disabled:opacity-50 cursor-pointer"
          >
            Leave it
          </button>
        </div>
      )}
    </div>
  );
}

function ModeOption({ active, sticker, title, description, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative text-left rounded-xl border p-4 cursor-pointer transition-colors duration-150 ${
        active ? 'border-[#0866FF] bg-[#F7FAFF]' : 'border-[#E4E7EC] bg-white hover:border-[#C9CED6]'
      }`}
    >
      {active && (
        <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-[#0866FF] text-white inline-flex items-center justify-center">
          <Icon name="check" size={12} strokeWidth={3} />
        </span>
      )}
      <span className="w-9 h-9 rounded-lg bg-[#F2F6FF] text-[#0866FF] inline-flex items-center justify-center">
        <Icon name={sticker === 'heart' ? 'users' : 'user'} size={18} strokeWidth={1.8} />
      </span>
      <span className="block mt-3 text-[15px] font-semibold text-[#10131F]">{title}</span>
      <span className="block mt-0.5 text-[13px] text-[#6B7280] leading-snug">{description}</span>
    </button>
  );
}

/* ---------- page ---------- */

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();

  // Active room state
  const [activeRoom, setActiveRoom] = useState(null);
  const [leavingActiveRoom, setLeavingActiveRoom] = useState(false);

  // Rooms list state
  const [availableRooms, setAvailableRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRooms, setTotalRooms] = useState(0);

  // Create room modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createRoomName, setCreateRoomName] = useState('');
  const [createMode, setCreateMode] = useState('SOLO');
  const [maxPlayers, setMaxPlayers] = useState(10);
  const [maxTeams, setMaxTeams] = useState(4);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState('');

  // Join room modal / input state
  const [directRoomCode, setDirectRoomCode] = useState('');

  // Resizable sidebar (drag its right edge)
  const [sideWidth, setSideWidth] = useState(220);
  const startSideDrag = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sideWidth;
    const move = (ev) => setSideWidth(Math.min(360, Math.max(180, startW + ev.clientX - startX)));
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };
  const [directJoinLoading, setDirectJoinLoading] = useState(false);
  const [directJoinError, setDirectJoinError] = useState('');

  const [modalTargetRoom, setModalTargetRoom] = useState(null);
  const [modalRoomCode, setModalRoomCode] = useState('');
  const [modalJoinLoading, setModalJoinLoading] = useState(false);
  const [modalJoinError, setModalJoinError] = useState('');

  // Fetch active room for user
  const [activeRoomInfo, setActiveRoomInfo] = useState(null); // { members, maxPlayers }
  const activeRoomKey = activeRoom?.roomCode || activeRoom?.roomId || null;
  useEffect(() => {
    if (!activeRoomKey) return undefined;
    let alive = true;
    roomsApi
      .get(activeRoomKey)
      .then((snap) => {
        if (!alive) return;
        const r = snap?.room || {};
        setActiveRoomInfo({
          members: snap?.members || [],
          capacity: r.mode === 'TEAM' ? (r.maxTeams || 0) * 4 : r.maxPlayers,
        });
      })
      .catch(() => alive && setActiveRoomInfo(null));
    return () => {
      alive = false;
    };
  }, [activeRoomKey]);

  const fetchActiveRoom = useCallback(async () => {
    if (!user) return;
    try {
      const res = await roomsApi.getActive();
      if (res && res.hasActiveRoom) {
        setActiveRoom(res);
      } else {
        setActiveRoom(null);
      }
    } catch {
      setActiveRoom(null);
    }
  }, [user]);

  // Fetch available rooms
  const fetchAvailableRooms = useCallback(async () => {
    try {
      const res = await roomsApi.listAvailable({ page, size: 10 });
      if (res && res.content) {
        setAvailableRooms(res.content);
        setTotalPages(res.totalPages || 0);
        setTotalRooms(res.totalElements ?? res.content.length);
      } else if (Array.isArray(res)) {
        setAvailableRooms(res);
        setTotalRooms(res.length);
      }
    } catch (err) {
      console.warn('Failed to fetch available rooms:', err);
    } finally {
      setLoadingRooms(false);
    }
  }, [page]);

  // Leave active room
  const handleLeaveActiveRoom = async (targetIdOrCode) => {
    const idToLeave = targetIdOrCode || activeRoom?.roomId || activeRoom?.roomCode;
    if (!idToLeave) return;
    if (!confirm('Leave your current room?')) return;
    setLeavingActiveRoom(true);
    try {
      await roomsApi.leave(idToLeave);
      setActiveRoom(null);
      setDirectJoinError('');
      setCreateError('');
      setModalJoinError('');
      fetchAvailableRooms();
      toast({
        sticker: 'ghost',
        tone: 'sky',
        title: pick(['Poof! You left the room', 'You slipped out quietly']),
        message: 'No hard feelings. Plenty more clashes out there!',
      });
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t leave the room', message: err.message || 'Please try again.' });
    } finally {
      setLeavingActiveRoom(false);
    }
  };

  useEffect(() => {
    fetchAvailableRooms();
    fetchActiveRoom();
    const interval = setInterval(() => {
      fetchAvailableRooms();
      fetchActiveRoom();
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchAvailableRooms, fetchActiveRoom]);

  // Auth guard + first-time profile setup (avatar + nickname)
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login?redirect=/dashboard');
    } else if (!authLoading && user && !user.profileComplete) {
      router.replace('/welcome');
    }
  }, [authLoading, user, router]);

  const goToRoom = (code) => router.push(`/rooms/${code}`);

  const openCreateModal = () => {
    if (activeRoom) return;
    setCreateRoomName('');
    setCreateError('');
    setShowCreateModal(true);
  };

  const joinedToast = (snapshot) =>
    toast({
      sticker: 'gg',
      tone: 'mint',
      title: pick(['You’re in!', 'Warp complete!', 'Door’s open — welcome!']),
      message: `Welcome to ${snapshot?.room?.roomName || 'the room'}. Good luck, have fun!`,
    });

  // Handle Create Room
  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (activeRoom) return;
    setCreateLoading(true);
    setCreateError('');

    try {
      const payload = {
        roomName: createRoomName.trim(),
        mode: createMode,
        durationMinutes: parseInt(durationMinutes, 10),
      };

      if (createMode === 'TEAM') {
        payload.maxTeams = parseInt(maxTeams, 10);
      } else {
        payload.maxPlayers = parseInt(maxPlayers, 10);
      }

      const snapshot = await roomsApi.create(payload);
      const codeOrId = snapshot.room?.roomCode || snapshot.room?.id;
      setShowCreateModal(false);
      toast({
        sticker: 'rocket',
        tone: 'brand',
        title: 'Your room is live!',
        message: snapshot.room?.roomCode
          ? `Share the code ${snapshot.room.roomCode} and round up your friends.`
          : 'Round up your friends!',
      });
      router.push(`/rooms/${codeOrId}`);
    } catch (err) {
      const msg = err.data?.message || err.message || 'Failed to create room';
      setCreateError(msg);
      fetchActiveRoom();
    } finally {
      setCreateLoading(false);
    }
  };

  // Handle Direct Join with Code
  const handleDirectJoin = async (e) => {
    e.preventDefault();
    if (activeRoom || !directRoomCode.trim()) return;
    setDirectJoinLoading(true);
    setDirectJoinError('');

    try {
      const snapshot = await roomsApi.join({
        roomCode: directRoomCode.trim().toUpperCase(),
      });
      const codeOrId = snapshot.room?.roomCode || snapshot.room?.id;
      joinedToast(snapshot);
      router.push(`/rooms/${codeOrId}`);
    } catch (err) {
      const msg = err.data?.message || err.message || 'Failed to join room';
      setDirectJoinError(msg);
      fetchActiveRoom();
    } finally {
      setDirectJoinLoading(false);
    }
  };

  // Handle Modal Join from list
  const handleModalJoin = async (e) => {
    e.preventDefault();
    if (activeRoom || !modalRoomCode.trim()) return;
    setModalJoinLoading(true);
    setModalJoinError('');

    try {
      const snapshot = await roomsApi.join({
        roomCode: modalRoomCode.trim().toUpperCase(),
      });
      const codeOrId = snapshot.room?.roomCode || snapshot.room?.id;
      setModalTargetRoom(null);
      joinedToast(snapshot);
      router.push(`/rooms/${codeOrId}`);
    } catch (err) {
      const msg = err.data?.message || err.message || 'Failed to join room';
      setModalJoinError(msg);
      fetchActiveRoom();
    } finally {
      setModalJoinLoading(false);
    }
  };

  const isAdmin = user?.role === 'ROLE_ADMIN';
  const capacityLabel = createMode === 'TEAM' ? `${(parseInt(maxTeams, 10) || 0) * 4} players` : null;
  const name = user?.username || 'coder';
  const greeting = fill(pickStable(GREETINGS, name), { name: '\u0000' }).split('\u0000');
  const empty = pickStable(EMPTY_ROOMS, name);
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : null;

  const codeInputClass =
    'w-full h-12 rounded-lg border border-[#E4E7EC] bg-white text-center font-mono text-[20px] tracking-[0.3em] text-[#10131F] placeholder:text-[#C9CED6] focus:outline-none focus:border-[#0866FF] focus:shadow-[0_0_0_3px_rgba(8,102,255,0.12)] disabled:cursor-not-allowed disabled:opacity-60 transition-[border-color,box-shadow] duration-150 uppercase';

  const sectionLabel = 'px-3 mb-2 font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]';
  const sideItem = (active) =>
    `w-full h-9 px-3 rounded-md inline-flex items-center gap-2 text-[15px] text-left cursor-pointer transition-colors ${
      active ? 'bg-[#EAF2FF] text-[#0866FF]' : 'text-[#5D6375] hover:bg-[#F6F7F9] hover:text-[#10131F]'
    }`;
  // Use-case icon for each sidebar item (chat, problems, solo/squad room)
  const itemIcon = (name, active) => (
    <Icon name={name} size={17} strokeWidth={1.7} className={`shrink-0 ${active ? 'text-[#0866FF]' : 'text-[#A3A7B1]'}`} />
  );

  return (
    <div className="ws-font h-full w-full flex bg-white text-[#10131F] antialiased">
      <IconRail active="dashboard" />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header */}
        <header className="h-16 shrink-0 border-b border-[#EEF1F5] px-6 flex items-center justify-between gap-4">
          <h1 className="text-[25px] font-bold tracking-[-0.025em] text-[#0B0D14]">Dashboard</h1>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openCreateModal}
              disabled={Boolean(activeRoom)}
              className="md:hidden h-9 px-4 rounded-md bg-[#0866FF] text-white text-[14px] font-medium hover:bg-[#0657D9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              Create Room
            </button>
            <ProfileMenu />
          </div>
        </header>

        <div className="flex-1 min-h-0 flex">
          {/* Sidebar */}
          <aside style={{ width: sideWidth }} className="hidden lg:flex shrink-0 bg-[#FDFDFE] flex-col overflow-y-auto question-scrollbar">
            <div className="px-3 pt-6 pb-4 space-y-6 flex-1">
              <div>
                <div className={sectionLabel}>Play</div>
                <div className="space-y-1">
                  <button type="button" className={sideItem(true)}>
                    {itemIcon('message', true)} Global chat
                  </button>
                  <Link href="/problems" className={sideItem(false)}>
                    {itemIcon('fileCode', false)} Practice problems
                  </Link>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between pr-1">
                  <div className={sectionLabel}>Rooms</div>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    disabled={Boolean(activeRoom)}
                    aria-label="Host a room"
                    title={activeRoom ? 'Leave your room to host a new one' : 'Host a room'}
                    className="-mt-2 w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#F2F6FF] text-[#2F6BED] hover:bg-[#E6EEFF] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <Icon name="plus" size={14} strokeWidth={2.2} />
                  </button>
                </div>
                <div className="space-y-0.5">
                  {loadingRooms ? (
                    [0, 1, 2].map((i) => <div key={i} className="h-9 mx-3 rounded bg-[#F2F4F7] animate-pulse" />)
                  ) : availableRooms.length === 0 ? (
                    <p className="px-3 py-1 text-[13.5px] text-[#9AA0AE]">No open rooms right now.</p>
                  ) : (
                    availableRooms.map((r) => {
                      const mine = activeRoom && (activeRoom.roomId === r.id || activeRoom.roomCode === r.roomCode);
                      const full = r.maxPlayers && r.currentPlayers >= r.maxPlayers;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          title={full ? `${r.roomName || 'Room'} is full` : r.roomName || 'Room'}
                          onClick={() => {
                            if (mine) {
                              goToRoom(activeRoom.roomCode || activeRoom.roomId);
                              return;
                            }
                            if (activeRoom || full) return;
                            setModalTargetRoom(r);
                            setModalRoomCode('');
                            setModalJoinError('');
                          }}
                          className={`${sideItem(Boolean(mine))} ${!mine && (activeRoom || full) ? 'opacity-60 cursor-not-allowed' : ''}`}
                        >
                          {itemIcon(r.mode === 'TEAM' ? 'users' : 'user', Boolean(mine))}
                          <span className="truncate">{r.roomName || 'Untitled room'}</span>
                          {mine && <span className="ml-auto w-2 h-2 rounded-full bg-[#EF4444] shrink-0" title="You're in this room" />}
                        </button>
                      );
                    })
                  )}
                </div>
                {totalPages > 1 && (
                  <div className="mt-2 px-3 flex items-center justify-between text-[12.5px] text-[#9AA0AE]">
                    <button type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="hover:text-[#3F4452] disabled:opacity-40 cursor-pointer">
                      ← Prev
                    </button>
                    <span>
                      {page + 1}/{totalPages}
                    </span>
                    <button type="button" disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)} className="hover:text-[#3F4452] disabled:opacity-40 cursor-pointer">
                      Next →
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-[#EEF1F5] px-3 pt-5 pb-6">
              <div className={sectionLabel}>How to play</div>
              <ol className="space-y-3 px-3">
                {HOW_TO_PLAY.map((step, i) => (
                  <li key={step.title} className="flex gap-2.5">
                    <span className="w-5 h-5 shrink-0 rounded-full bg-[#F2F4F7] text-[11px] font-semibold text-[#5D6375] inline-flex items-center justify-center mt-px">
                      {i + 1}
                    </span>
                    <span className="text-[13.5px] leading-snug text-[#5D6375]">{step.title}</span>
                  </li>
                ))}
              </ol>
            </div>
          </aside>

          <div className="hidden lg:flex">
            <ResizeHandle direction="vertical" onMouseDown={startSideDrag} />
          </div>

          {/* Global chat */}
          <GlobalChat user={user} />

          {/* Right column */}
          <aside className="hidden md:flex w-[320px] lg:w-[360px] xl:w-[400px] shrink-0 border-l border-[#EEF1F5] flex-col overflow-y-auto question-scrollbar">
            <div className="p-6 space-y-8">
              {/* Practice card */}
              <section className="relative overflow-hidden rounded-xl bg-[#F3F7FF] px-6 py-7">
                <h2 className="text-[23px] font-bold tracking-[-0.02em] text-[#10131F]">Practice</h2>
                <p className="mt-2 text-[15px] leading-snug text-[#6B7280] max-w-[200px]">
                  Create your own room to practice with friends, or warm up solo.
                </p>
                <div className="mt-6 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={openCreateModal}
                    disabled={Boolean(activeRoom)}
                    title={activeRoom ? 'Leave your active room to create a new one' : 'Create a room'}
                    className="h-10 px-5 rounded-md bg-[#0866FF] text-white text-[15px] font-medium hover:bg-[#0657D9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Create Room
                  </button>
                  <Link href="/problems" className="h-10 px-3.5 inline-flex items-center rounded-md text-[15px] font-medium text-[#2F6BED] hover:bg-white">
                    Solve problems
                  </Link>
                </div>
                <span className="absolute right-3 top-3 pointer-events-none">
                  <Sticker name="rocket" size={124} tilt={10} />
                </span>
              </section>

              {/* Your room */}
              <section>
                <h3 className="mb-3 font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">Active room</h3>
                {activeRoom ? (
                  <div>
                    <button
                      type="button"
                      onClick={() => goToRoom(activeRoom.roomCode || activeRoom.roomId)}
                      title="Open your room"
                      className="w-full text-left rounded-xl border border-[#E6EAF0] bg-white px-5 py-4 hover:border-[#D5DCE6] hover:shadow-[0_4px_14px_rgba(16,19,31,0.06)] transition-[border-color,box-shadow] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-heading text-[16.5px] font-bold tracking-[-0.01em] text-[#10131F] truncate">{activeRoom.roomName || 'My room'}</span>
                          {activeRoom.roomCode && (
                            <span className="inline-flex items-center gap-1 text-[13px] text-[#9AA0AE] shrink-0" title="Room code (only you, the host, can see it)">
                              <Icon name="key" size={13} strokeWidth={1.7} />
                              <span className="font-mono tracking-[0.08em]">{activeRoom.roomCode}</span>
                            </span>
                          )}
                        </div>
                        {activeRoomInfo && (
                          <span className="text-[13px] text-[#9AA0AE] whitespace-nowrap">
                            {activeRoomInfo.members.length} {activeRoomInfo.members.length === 1 ? 'Player' : 'Players'}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          <span className="h-[22px] px-2 inline-flex items-center rounded bg-[#F2F6FF] text-[#2F6BED] text-[11px] font-medium uppercase">
                            {activeRoom.mode === 'TEAM' ? 'Squads' : 'Solo'}
                          </span>
                        </div>
                        {activeRoomInfo && activeRoomInfo.members.length > 0 && (
                          <span className="flex -space-x-2">
                            {activeRoomInfo.members.slice(0, 5).map((m) => (
                              <Avatar key={m.userId} name={m.displayName || m.username} avatar={m.avatarKey} size="xs" plain className="ring-2 ring-white" />
                            ))}
                            {activeRoomInfo.members.length > 5 && (
                              <span className="w-6 h-6 rounded-full ring-2 ring-white bg-[#E6F8F4] text-[10px] font-semibold text-[#22B39B] inline-flex items-center justify-center">
                                +{activeRoomInfo.members.length - 5}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </button>
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        disabled={leavingActiveRoom}
                        onClick={() => handleLeaveActiveRoom()}
                        className="h-7 px-2 rounded-md text-[13px] text-[#9AA0AE] hover:text-[#EC4B67] hover:bg-[#FDEDEF] disabled:opacity-50 cursor-pointer"
                      >
                        {leavingActiveRoom ? 'Leaving…' : 'Leave room'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleDirectJoin} className="space-y-2">
                    <div className="rounded-xl border border-dashed border-[#E4E7EC] px-5 py-4 text-[14px] text-[#9AA0AE]">
                      You’re not in a room. Pick one on the left, create your own, or enter a code below.
                    </div>
                    <div className="h-11 rounded-lg border border-[#E4E7EC] bg-white flex items-center pl-3 pr-1 gap-2 focus-within:border-[#0866FF] transition-colors">
                      <Icon name="key" size={15} strokeWidth={1.6} className="text-[#A3A7B1] shrink-0" />
                      <input
                        id="dash-room-code"
                        aria-label="Room code"
                        placeholder="Room code, e.g. 4QDNLK"
                        maxLength={10}
                        value={directRoomCode}
                        onChange={(e) => setDirectRoomCode(e.target.value.toUpperCase())}
                        className="flex-1 min-w-0 bg-transparent outline-none text-[14.5px] tracking-[0.1em] uppercase text-[#10131F] placeholder:normal-case placeholder:tracking-normal placeholder:text-[#A3A7B1]"
                      />
                      <button
                        type="submit"
                        disabled={directJoinLoading || !directRoomCode.trim()}
                        className="h-9 px-4 rounded-md bg-[#0866FF] text-white text-[13.5px] font-medium hover:bg-[#0657D9] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {directJoinLoading ? 'Joining…' : 'Join'}
                      </button>
                    </div>
                    {directJoinError && (
                      <RoomConflictAlert message={directJoinError} leaving={leavingActiveRoom} onRejoin={goToRoom} onLeave={handleLeaveActiveRoom} />
                    )}
                  </form>
                )}
              </section>

              {/* Finished contests: results + AI recap */}
              <RecentContests />

              {/* Online players */}
              <OnlinePlayers me={user} />
            </div>
          </aside>
        </div>
      </div>

      {/* MODAL: Create Room */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Host a new room"
        description="Set the rules. You’ll pick problems once your friends are in."
        maxWidth="max-w-lg"
        sticker="rocket"
      >
        <form onSubmit={handleCreateRoom} className="space-y-5">
          {createError && (
            <RoomConflictAlert
              message={createError}
              leaving={leavingActiveRoom}
              onRejoin={(code) => {
                setShowCreateModal(false);
                goToRoom(code);
              }}
              onLeave={handleLeaveActiveRoom}
            />
          )}

          <Input
            label="Room name"
            required
            autoFocus
            minLength={3}
            maxLength={40}
            placeholder="e.g. Friday Night Code Fight"
            value={createRoomName}
            onChange={(e) => setCreateRoomName(e.target.value)}
            hint="3–40 characters. Make it legendary."
          />

          <div className="space-y-2">
            <span className="block text-[14px] font-medium text-[#1E2130]">Game mode</span>
            <div className="grid grid-cols-2 gap-4">
              <ModeOption
                active={createMode === 'SOLO'}
                sticker="bolt"
                color="bg-sky-soft"
                title="Solo"
                description="Free-for-all. Every coder for themselves."
                onClick={() => setCreateMode('SOLO')}
              />
              <ModeOption
                active={createMode === 'TEAM'}
                sticker="heart"
                color="bg-tangerine-soft"
                title="Squads"
                description="Teams of 4 battle it out for points."
                onClick={() => setCreateMode('TEAM')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {createMode === 'SOLO' ? (
              <Input
                label="Max players"
                type="number"
                min={2}
                max={100}
                required
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(e.target.value)}
                hint="2–100"
              />
            ) : (
              <Input
                label="Max squads"
                type="number"
                min={2}
                max={25}
                required
                value={maxTeams}
                onChange={(e) => setMaxTeams(e.target.value)}
                hint={`2–25 · ${capacityLabel}`}
              />
            )}
            <Input
              label="Minutes on the clock"
              type="number"
              min={5}
              max={300}
              required
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              hint="5–300"
            />
          </div>

          <div className="flex flex-wrap gap-2 -mt-1">
            {DURATION_PRESETS.map(({ m, label }) => {
              const selected = Number(durationMinutes) === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDurationMinutes(m)}
                  className={`h-8 px-3 rounded-full border text-[12.5px] font-medium cursor-pointer transition-colors duration-150 ${
                    selected ? 'border-[#0866FF] bg-[#F2F6FF] text-[#2F6BED]' : 'border-[#E4E7EC] bg-white text-[#5D6375] hover:border-[#C9CED6]'
                  }`}
                >
                  {label} · {m}m
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setShowCreateModal(false)}>
              Maybe later
            </Button>
            <Button type="submit" disabled={createLoading}>
              {createLoading ? 'Building your arena…' : 'Open the room!'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Join Room with Code (from list) */}
      <Modal
        isOpen={Boolean(modalTargetRoom)}
        onClose={() => setModalTargetRoom(null)}
        title={`Join ${modalTargetRoom?.roomName || 'room'}`}
        description="Rooms are private. Ask the host for the secret code."
        sticker="code"
      >
        <form onSubmit={handleModalJoin} className="space-y-4">
          {modalTargetRoom && (
            <div className="flex items-center gap-3 rounded-lg border border-[#EEF1F5] bg-[#F9FAFB] px-3.5 py-3">
              <Avatar name={modalTargetRoom.adminUsername || 'Host'} size="sm" plain />
              <div className="min-w-0 flex-1 text-[13.5px]">
                <span className="text-[#9AA0AE]">Hosted by </span>
                <span className="font-medium text-[#10131F]">{modalTargetRoom.adminUsername || 'someone'}</span>
              </div>
              <Badge value={modalTargetRoom.mode} />
              <span className="text-[13px] text-[#5D6375] tabular-nums">
                {modalTargetRoom.currentPlayers}/{modalTargetRoom.maxPlayers}
              </span>
            </div>
          )}

          {modalJoinError && (
            <RoomConflictAlert
              message={modalJoinError}
              leaving={leavingActiveRoom}
              onRejoin={(code) => {
                setModalTargetRoom(null);
                goToRoom(code);
              }}
              onLeave={handleLeaveActiveRoom}
            />
          )}

          <input
            aria-label="Room code"
            required
            autoFocus
            maxLength={10}
            placeholder="4QDNLK"
            value={modalRoomCode}
            onChange={(e) => setModalRoomCode(e.target.value.toUpperCase())}
            className={codeInputClass}
          />

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setModalTargetRoom(null)}>
              Nah
            </Button>
            <Button type="submit" disabled={modalJoinLoading || !modalRoomCode.trim()}>
              {modalJoinLoading ? 'Warping in…' : 'Let me in!'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
