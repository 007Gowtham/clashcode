'use client';

import React, { useEffect, useState, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { roomsApi, problemsApi, submissionsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import {
  createStompClient,
  subscribeToRoomUpdates,
  subscribeToLeaderboard,
  subscribeToUserNotifications,
} from '@/lib/stomp';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import CodeEditor from '@/components/CodeEditor';
import ProblemStatement from '@/components/ProblemStatement';
import TestCaseConsole, { ResultPanel, SubmissionTabLabel } from '@/components/TestCaseConsole';
import { DifficultyPill, EditorToolbar, PanelTab, ResizeHandle, TimerPill, tidyCode } from '@/components/EditorChrome';
import SubmissionList from '@/components/arena/SubmissionList';
import { ArenaShell } from '@/components/arena/ArenaShell';
import { PageShell } from '@/components/arena/PageShell';
import { IconRail } from '@/components/arena/IconRail';
import ProfileMenu from '@/components/arena/ProfileMenu';
import GlobalChat from '@/components/arena/GlobalChat';
import { Avatar } from '@/components/ui/Avatar';
import { AiRecap } from '@/components/arena/AiRecap';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { Sticker } from '@/components/fun/Sticker';
import { useToast } from '@/components/fun/Toaster';
import { verdictToast, pick, AWARD_STYLE } from '@/lib/funCopy';
import useResizableWorkspace from '@/hooks/useResizableWorkspace';

import { DEFAULT_USER_TEMPLATES, buildCodeCache, buildSource, splitTemplate } from '@/lib/starterCode';

function RoomDetailsContent({ params }) {
  const resolvedParams = React.use(params);
  const roomId = resolvedParams.id;
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { toast, celebrate } = useToast();

  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Derived contest states
  const roomStatus = snapshot?.room?.status;
  const isContestActive = roomStatus === 'IN_PROGRESS' || roomStatus === 'STARTED';
  const isContestEnded = roomStatus === 'ENDED';

  // Lobby team state
  const [newTeamName, setNewTeamName] = useState('');
  const [teamError, setTeamError] = useState('');
  const [copiedTeamCode, setCopiedTeamCode] = useState(null);
  // Lobby pop-ups: player details / squad details
  const [selectedPlayerId, setSelectedPlayerId] = useState(null);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [showCreateTeamModal, setShowCreateTeamModal] = useState(false);
  const [selectedTeamRowId, setSelectedTeamRowId] = useState(null);

  // Team code join modal state
  const [modalTargetTeam, setModalTargetTeam] = useState(null);
  const [modalTeamCode, setModalTeamCode] = useState('');
  const [modalTeamError, setModalTeamError] = useState('');

  // Admin Problem selection state
  const [availableProblems, setAvailableProblems] = useState([]);
  const [selectedProblemIds, setSelectedProblemIds] = useState([]);
  const [contestProblems, setContestProblems] = useState([]);
  const [showProblemSelector, setShowProblemSelector] = useState(false);

  // Contest Arena Tabs: 'problem' | 'leaderboard' | 'submissions'
  const [activeTab, setActiveTab] = useState('problem');
  const [activeContestProblemIndex, setActiveContestProblemIndex] = useState(0);
  const [leaderboardScores, setLeaderboardScores] = useState([]);
  const [roomSubmissions, setRoomSubmissions] = useState([]);
  const [finalResults, setFinalResults] = useState(null);

  // Code editor state
  const [language, setLanguage] = useState('PYTHON');
  const [userCode, setUserCode] = useState('');
  const [codeCache, setCodeCache] = useState({});
  const [executing, setExecuting] = useState(false);
  // Run / Submit results are kept per problem (like LeetCode): { [problemId]: { run, submit, tabOpen } }
  const [resultsByProblem, setResultsByProblem] = useState({});
  const [executingMode, setExecutingMode] = useState(null); // 'RUN' | 'SUBMIT' while judging
  const [executingProblemId, setExecutingProblemId] = useState(null);

  // Arena chrome state
  const [consoleOpen, setConsoleOpen] = useState(true);
  // Temporary submission tab (Pending → verdict); gone after a reload, like LeetCode
  const [menuOpen, setMenuOpen] = useState(false);

  // Resizable Workspace State
  const {
    containerRef: workspaceRef,
    leftWidth,
    bottomHeight,
    startHorizontalDrag,
    startVerticalDrag,
  } = useResizableWorkspace({
    defaultLeftPercent: 30,
    minLeftPercent: 20,
    maxLeftPercent: 80,
    defaultBottomHeight: 250,
    minBottomHeight: 100,
    maxBottomHeight: 550,
  });

  // Countdown timer state
  const [timeLeft, setTimeLeft] = useState('--:--');

  const stompClientRef = useRef(null);
  const activeContestProblem = contestProblems[activeContestProblemIndex] || null;
  const activeProblemId = activeContestProblem?.problemId || null;
  const roomUuid = snapshot?.room?.id || roomId;

  // Per-problem result state, derived for the problem on screen
  const problemResults = (activeProblemId && resultsByProblem[activeProblemId]) || {};
  const runResult = problemResults.run || null;
  const submitResult = problemResults.submit || null;
  const submitTabOpen = Boolean(problemResults.tabOpen);
  const executingHere = executing && executingProblemId === activeProblemId;
  const updateProblemResults = (pid, patch) =>
    setResultsByProblem((all) => ({ ...all, [pid]: { ...all[pid], ...patch } }));
  const setSubmitTabOpen = (open) => activeProblemId && updateProblemResults(activeProblemId, { tabOpen: open });

  // The player's code is saved per room + problem + language, so switching problems never loses it
  const codeKey = (pid, lang) => `clashcode:code:${roomUuid}:${pid}:${lang}`;
  const langKey = (pid) => `clashcode:lang:${roomUuid}:${pid}`;
  const loadSaved = (key) => {
    try { return window.localStorage.getItem(key); } catch { return null; }
  };
  const save = (key, value) => {
    try { window.localStorage.setItem(key, value); } catch { /* storage full or blocked */ }
  };
  const updateCode = (code) => {
    setUserCode(code);
    if (activeProblemId) save(codeKey(activeProblemId, language), code);
  };

  // Load the problem's code: the saved draft if any, else the starter template
  useEffect(() => {
    if (activeContestProblem) {
      const pid = activeContestProblem.problemId;
      const cache = buildCodeCache(activeContestProblem.starterCodes);
      const languages = (activeContestProblem.starterCodes || []).map((sc) => sc.language);
      const savedLang = loadSaved(langKey(pid));
      const lang = savedLang && (languages.length === 0 || languages.includes(savedLang))
        ? savedLang
        : activeContestProblem.starterCodes?.[0]?.language || 'PYTHON';
      setLanguage(lang);
      setUserCode(loadSaved(codeKey(pid, lang)) ?? (cache[lang]?.userCode || DEFAULT_USER_TEMPLATES[lang]));
      setCodeCache(cache);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeContestProblem, roomUuid]);

  // Leaving the Result tab of a problem that has none
  useEffect(() => {
    if (activeTab === 'result' && !submitTabOpen) setActiveTab('problem');
  }, [activeProblemId, activeTab, submitTabOpen]);

  const handleLanguageChange = (newLang) => {
    setCodeCache((prev) => ({
      ...prev,
      [language]: { ...prev[language], userCode },
    }));
    setLanguage(newLang);
    if (activeProblemId) save(langKey(activeProblemId), newLang);
    const saved = activeProblemId ? loadSaved(codeKey(activeProblemId, newLang)) : null;
    setUserCode(saved ?? (codeCache[newLang]?.userCode || DEFAULT_USER_TEMPLATES[newLang]));
  };

  // Hidden imports + player code + hidden I/O wrapper
  const buildFullCode = () => buildSource(codeCache[language], userCode);

  // Fetch Room Snapshot
  const fetchRoom = useCallback(async () => {
    try {
      const data = await roomsApi.get(roomId);
      setSnapshot(data);
      return data;
    } catch (err) {
      if (err.status === 401) {
        router.push(`/login?redirect=/rooms/${roomId}`);
        return null;
      }
      setError(err.message || 'Failed to load room');
      return null;
    } finally {
      setLoading(false);
    }
  }, [roomId, router]);

  // Fetch Contest Problems
  const fetchContestProblems = useCallback(async (targetId) => {
    try {
      const idToUse = targetId || snapshot?.room?.id || roomId;
      const list = await roomsApi.getContestProblems(idToUse);
      if (Array.isArray(list) && list.length > 0) {
        setContestProblems(list);
      }
      return list;
    } catch (err) {
      console.warn('Contest problems fetch error:', err.message);
      return [];
    }
  }, [roomId, snapshot?.room?.id]);

  // Fetch Room Submissions
  const fetchRoomSubmissions = useCallback(async (targetId) => {
    try {
      const idToUse = targetId || snapshot?.room?.id || roomId;
      const data = await submissionsApi.getRoomSubmissions(idToUse, { size: 50 });
      setRoomSubmissions(data.content || []);
    } catch (err) {
      console.warn('Failed to fetch room submissions:', err);
    }
  }, [roomId, snapshot?.room?.id]);

  // Fetch Room Leaderboard
  const fetchLeaderboard = useCallback(async (targetId) => {
    try {
      const idToUse = targetId || snapshot?.room?.id || roomId;
      const list = await submissionsApi.getRoomLeaderboard(idToUse);
      setLeaderboardScores(list || []);
    } catch (err) {
      console.warn('Failed to fetch room leaderboard:', err);
    }
  }, [roomId, snapshot?.room?.id]);

  // Final results (standings + fun awards) once the contest is over
  const fetchFinalResults = useCallback(async (targetId) => {
    try {
      const data = await submissionsApi.getRoomResults(targetId || snapshot?.room?.id || roomId);
      setFinalResults(data);
    } catch (err) {
      console.warn('Failed to fetch final results:', err);
    }
  }, [roomId, snapshot?.room?.id]);

  // Fetch published problems for Admin selector
  const fetchAvailableProblems = useCallback(async () => {
    try {
      const data = await problemsApi.list({ size: 50 });
      setAvailableProblems(data.content || []);
    } catch (err) {
      console.warn('Failed to fetch published problems:', err);
    }
  }, []);

  // Initial Data Load
  useEffect(() => {
    if (!authLoading) {
      fetchRoom().then((data) => {
        if (
          data &&
          (data.room.status === 'IN_PROGRESS' ||
            data.room.status === 'STARTED' ||
            data.room.status === 'ENDED')
        ) {
          const roomUuid = data.room.id;
          fetchContestProblems(roomUuid);
          fetchRoomSubmissions(roomUuid);
          fetchLeaderboard(roomUuid);
          if (data.room.status === 'ENDED') {
            fetchFinalResults(roomUuid);
          }
        }
      });
      fetchAvailableProblems();
    }
  }, [
    authLoading,
    fetchRoom,
    fetchContestProblems,
    fetchRoomSubmissions,
    fetchLeaderboard,
    fetchAvailableProblems,
    fetchFinalResults,
  ]);

  // Auto-polling fallback while WAITING
  useEffect(() => {
    if (snapshot?.room?.status === 'WAITING') {
      const interval = setInterval(async () => {
        try {
          const data = await roomsApi.get(roomId);
          if (data && (data.room.status === 'IN_PROGRESS' || data.room.status === 'STARTED')) {
            setSnapshot(data);
            const targetUuid = data.room.id || roomId;
            await Promise.all([
              fetchContestProblems(targetUuid),
              fetchRoomSubmissions(targetUuid),
              fetchLeaderboard(targetUuid),
            ]);
            clearInterval(interval);
          }
        } catch {
          // ignore network poll error
        }
      }, 1500);

      return () => clearInterval(interval);
    }
  }, [roomId, snapshot?.room?.status, fetchContestProblems, fetchRoomSubmissions, fetchLeaderboard]);

  // Live Timer Countdown
  useEffect(() => {
    if (!isContestActive) return;

    const updateTimer = () => {
      const now = Date.now();
      const end = snapshot?.room?.endsAt
        ? new Date(snapshot.room.endsAt).getTime()
        : now + (snapshot?.room?.durationMinutes || 30) * 60000;
      const diffSec = Math.max(0, Math.floor((end - now) / 1000));
      const mins = Math.floor(diffSec / 60);
      const secs = diffSec % 60;
      setTimeLeft(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);

      if (diffSec <= 0) {
        fetchRoom();
        fetchLeaderboard(snapshot?.room?.id || roomId);
      }
    };

    updateTimer();
    const timerId = setInterval(updateTimer, 1000);
    return () => clearInterval(timerId);
  }, [
    snapshot?.room?.endsAt,
    snapshot?.room?.durationMinutes,
    isContestActive,
    roomId,
    fetchRoom,
    fetchLeaderboard,
  ]);

  // STOMP WebSocket Connection
  useEffect(() => {
    if (!user) return;

    const handleIncomingRoomEvent = (event) => {
      if (!event) return;

      const isStarted =
        event.type === 'ROOM_STARTED' ||
        event.data?.status === 'IN_PROGRESS' ||
        event.status === 'IN_PROGRESS';

      if (isStarted) {
        if (event.type === 'ROOM_STARTED') {
          toast({ sticker: 'rocket', tone: 'brand', title: pick(['3… 2… 1… CODE!', 'The battle has begun!', 'Fingers on keyboards!']), message: 'Problems are unlocked. May the best coder win!' });
        }
        fetchRoom().then((data) => {
          if (data) {
            const roomUuid = data.room.id || roomId;
            fetchContestProblems(roomUuid);
            fetchRoomSubmissions(roomUuid);
            fetchLeaderboard(roomUuid);
          }
        });
      } else if (event.type === 'ROOM_ENDED' || event.data?.status === 'ENDED') {
        const early = event.data?.reason && !/timer|duration/i.test(event.data.reason);
        toast({ sticker: 'trophy', tone: 'sun', title: early ? 'Contest ended' : 'Time’s up!', message: early ? `${event.data.reason}. Here are the results.` : 'Pens down. Let’s see who takes the crown.' });
        fetchRoom().then((data) => {
          if (data) {
            fetchLeaderboard(data.room.id || roomId);
            fetchFinalResults(data.room.id || roomId);
          }
        });
      } else if (event.type === 'ROOM_CLOSED') {
        toast({ sticker: 'ghost', tone: 'sky', title: 'The host closed this room', message: 'Everyone’s been sent home. Find another clash!' });
        router.push('/dashboard');
      } else if (event.type === 'PLAYER_DISQUALIFIED' && event.targetUserId === user?.id) {
        toast({ sticker: 'oof', tone: 'pink', title: 'No squad, no battle', message: 'You weren’t in a full team when the contest started.' });
        router.push('/dashboard');
      } else if (event.type === 'PLAYER_KICKED' && event.targetUserId === user?.id) {
        toast({ sticker: 'oof', tone: 'pink', title: 'You were kicked from the room', message: 'The host showed you the door. Plenty more rooms out there!' });
        router.push('/dashboard');
      } else {
        if (event.type === 'PLAYER_JOINED' && event.data?.userId && event.data.userId !== user?.id) {
          toast({ sticker: 'gg', tone: 'mint', title: `${event.data.username || 'Someone'} slid into the room!`, message: pick(['Say hi 👋', 'The plot thickens…', 'More rivals, more fun.']), duration: 3000 });
        } else if (event.type === 'PLAYER_LEFT' && event.data?.userId !== user?.id) {
          toast({ sticker: 'ghost', tone: 'sky', title: `${event.data?.username || 'Someone'} left the room`, message: 'One less rival. Hmm.', duration: 3000 });
        } else if (event.type === 'TEAM_CREATED') {
          toast({ sticker: 'heart', tone: 'tangerine', title: `Squad “${event.data?.teamName || 'new squad'}” assembled!`, duration: 3000 });
        }
        fetchRoom();
      }
    };

    const client = createStompClient({
      onConnect: () => {
        subscribeToRoomUpdates(client, roomId, handleIncomingRoomEvent);
        if (snapshot?.room?.id && snapshot.room.id !== roomId) {
          subscribeToRoomUpdates(client, snapshot.room.id, handleIncomingRoomEvent);
        }

        const handleScoreUpdate = () => {
          fetchLeaderboard(snapshot?.room?.id || roomId);
          fetchRoomSubmissions(snapshot?.room?.id || roomId);
        };

        subscribeToLeaderboard(client, roomId, handleScoreUpdate);
        if (snapshot?.room?.id && snapshot.room.id !== roomId) {
          subscribeToLeaderboard(client, snapshot.room.id, handleScoreUpdate);
        }

        subscribeToUserNotifications(client, (notification) => {
          if (!notification) return;
          if (notification.type === 'KICKED' || notification.type === 'PLAYER_KICKED') {
            toast({ sticker: 'oof', tone: 'pink', title: 'You were kicked from the room', message: 'The host showed you the door. Plenty more rooms out there!' });
            router.push('/dashboard');
          } else if (notification.type === 'PLAYER_DISQUALIFIED') {
            toast({ sticker: 'oof', tone: 'pink', title: 'No squad, no battle', message: 'You weren’t in a full team when the contest started.' });
            router.push('/dashboard');
          }
        });
      },
    });

    if (client) {
      client.activate();
      stompClientRef.current = client;
    }

    return () => {
      if (stompClientRef.current) {
        stompClientRef.current.deactivate();
      }
    };
  }, [user, roomId, snapshot?.room?.id, fetchRoom, fetchContestProblems, fetchRoomSubmissions, fetchLeaderboard, fetchFinalResults, router, toast]);

  // Handlers for room actions
  const handleStartContest = async () => {
    setActionLoading(true);
    setError('');
    try {
      await roomsApi.start(roomId);
      await fetchRoom();
    } catch (err) {
      const msg = err.data?.message || err.message || 'Failed to start contest';
      setError(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleLeaveRoom = async () => {
    const hostEndsContest = isContestActive && snapshot?.room?.adminId === user?.id;
    if (!confirm(hostEndsContest
      ? 'You are the host: leaving ends the contest for everyone and shows the final results. Continue?'
      : 'Are you sure you want to leave this room?')) return;
    try {
      await roomsApi.leave(roomId);
      if (hostEndsContest) {
        // Stay: the room is now ENDED, so this page switches to the results + AI recap
        const data = await fetchRoom();
        fetchFinalResults(data?.room?.id || roomId);
        return;
      }
      router.push('/dashboard');
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t leave the room', message: err.message || 'Please try again.' });
    }
  };

  const handleCloseRoom = async () => {
    if (!confirm('Are you sure you want to close and delete this room? All members will be removed.')) return;
    try {
      await roomsApi.close(roomId);
      router.push('/dashboard');
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t close the room', message: err.message || 'Please try again.' });
    }
  };

  const handleKickUser = async (userId) => {
    if (!confirm('Kick this player from the room?')) return;
    try {
      await roomsApi.kick(roomId, userId, 'Removed by room admin');
      fetchRoom();
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t kick that player', message: err.message || 'Please try again.' });
    }
  };

  // Team actions
  const handleCreateTeam = async (e) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    setActionLoading(true);
    setTeamError('');
    try {
      await roomsApi.createTeam(roomId, { name: newTeamName.trim() });
      setNewTeamName('');
      setShowCreateTeamModal(false);
      fetchRoom();
    } catch (err) {
      const msg = err.data?.message || err.message || 'Failed to create team';
      setTeamError(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitModalJoin = async (e) => {
    e.preventDefault();
    if (!modalTeamCode.trim()) return;
    setActionLoading(true);
    setModalTeamError('');
    try {
      await roomsApi.joinTeam(roomId, { teamCode: modalTeamCode.trim().toUpperCase() });
      setModalTargetTeam(null);
      setModalTeamCode('');
      fetchRoom();
    } catch (err) {
      const msg = err.data?.message || err.message || 'Failed to join team';
      setModalTeamError(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleLeaveTeam = async (teamId) => {
    if (!confirm('Leave this team?')) return;
    try {
      await roomsApi.leaveTeam(roomId, teamId);
      fetchRoom();
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t leave the squad', message: err.message || 'Please try again.' });
    }
  };

  const handleDeleteTeam = async (teamId) => {
    if (!confirm('Delete this team? All members will become unassigned.')) return;
    try {
      await roomsApi.deleteTeam(roomId, teamId);
      fetchRoom();
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t dissolve the squad', message: err.message || 'Please try again.' });
    }
  };

  const handleKickTeamMember = async (teamId, memberUserId) => {
    if (!confirm('Kick this member from the team?')) return;
    try {
      await roomsApi.kickTeamMember(roomId, teamId, memberUserId);
      fetchRoom();
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t kick that squad member', message: err.message || 'Please try again.' });
    }
  };

  // Run or Submit Code
  const handleRunOrSubmit = async (mode) => {
    if (!activeContestProblem || executing) return;
    setExecuting(true);
    setExecutingMode(mode);
    const pid = activeContestProblem.problemId;  // results belong to this problem even if the player switches
    setExecutingProblemId(pid);
    setError('');
    const setResult = (r) => updateProblemResults(pid, mode === 'SUBMIT' ? { submit: r } : { run: r });

    try {
      const initial = await submissionsApi.submit({
        problemId: activeContestProblem.problemId,
        roomId: snapshot?.room?.id || roomId,
        language,
        sourceCode: buildFullCode(),
        mode,
      });
      setResult(initial);

      // Poll until finished judging
      for (let i = 0; i < 30; i++) {
        await new Promise((res) => setTimeout(res, 1000));
        const res = await submissionsApi.get(initial.id);
        setResult(res);
        if (res.status === 'DONE') {
          const samples = res.sampleResults || [];
          const t = verdictToast(res.verdict, mode, samples.filter((s) => s.passed).length, samples.length || undefined);
          toast(t);
          if (t.celebrate) celebrate();
          break;
        }
      }

      // Refresh submissions & leaderboard
      const targetUuid = snapshot?.room?.id || roomId;
      fetchRoomSubmissions(targetUuid);
      fetchLeaderboard(targetUuid);
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'The judge didn’t respond', message: err.message || 'Please try again.' });
    } finally {
      setExecuting(false);
    }
  };

  const copyToClipboard = async (text, type) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard can be blocked (permissions / insecure context) — show the code instead
      toast({ sticker: 'code', tone: 'sky', title: 'Couldn’t reach your clipboard', message: `Here’s the code to share: ${text}`, duration: 6000 });
      return;
    }
    if (type === 'room') {
      toast({ sticker: 'code', tone: 'sun', title: 'Room code copied!', message: `Send ${text} to your friends.`, duration: 2500 });
    } else {
      setCopiedTeamCode(text);
      setTimeout(() => setCopiedTeamCode(null), 2000);
    }
  };

  // Loading state
  if (loading) {
    return (
      <PageShell active="rooms" title="Room">
        <div className="h-full flex flex-col items-center justify-center gap-3">
          <span className="w-6 h-6 rounded-full border-2 border-[#D5DEF5] border-t-[#0866FF] animate-spin" />
          <p className="text-[15px] text-[#6B7280]">Opening the room…</p>
        </div>
      </PageShell>
    );
  }

  // Error state
  if (error && !snapshot) {
    const activeCodeMatch = error.match(/active room \(([A-Z0-9_-]+)\)/i);
    const activeCode = activeCodeMatch ? activeCodeMatch[1] : null;

    return (
      <PageShell active="rooms" title="Room">
        <div className="h-full flex items-center justify-center p-6">
          <div className="max-w-[480px] w-full rounded-xl border border-[#E6EAF0] bg-white px-6 py-7 text-center">
            <h2 className="text-[19px] font-bold tracking-[-0.015em] text-[#10131F]">We couldn’t open this room</h2>
            <p className="mt-1.5 text-[14.5px] text-[#6B7280]">{error}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {activeCode && (
                <Link href={`/rooms/${activeCode}`} className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md bg-[#0866FF] text-white text-[14px] font-medium hover:bg-[#0657D9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                  Go to my room ({activeCode})
                </Link>
              )}
              <Link href="/dashboard" className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md border border-[#E4E7EC] bg-white text-[#3F4452] text-[14px] font-medium hover:bg-[#F6F7F9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                Back to dashboard
              </Link>
            </div>
          </div>
        </div>
      </PageShell>
    );
  }

  const room = snapshot?.room || {};
  const members = snapshot?.members || [];
  const teams = snapshot?.teams || [];
  const isAdmin = room.adminId === user?.id;
  const isTeamMode = room.mode === 'TEAM';
  const myMember = members.find((m) => m.userId === user?.id);
  const myTeam = isTeamMode ? teams.find((t) => t.id === myMember?.teamId) : null;
  const isInTeam = Boolean(myMember?.teamId);

  // =========================================================================
  // VIEW A: ACTIVE CONTEST ARENA (FULL SCREEN LEETCODE-STYLE CODE EDITOR)
  // =========================================================================
  if (isContestActive) {
    const [mm] = (timeLeft || '').split(':');
    const timerUrgent = timeLeft !== '--:--' && Number(mm) < 5;
    const stackMembers = members.slice(0, 4);
    const hostMember = members.find((m) => m.userId === room.adminId);
    const battleHostName = hostMember?.displayName || hostMember?.username || room.adminUsername || '';
    const hostTeamId = hostMember?.teamId || null;
    const extraMembers = Math.max(0, members.length - stackMembers.length);
    const teammates = isTeamMode && myTeam?.members ? myTeam.members.filter((m) => m.userId !== user?.id) : [];


    const handleResetCode = () => {
      if (!confirm('Reset your code to the starter template?')) return;
      const starter = activeContestProblem?.starterCodes?.find((sc) => sc.language === language);
      updateCode(starter ? splitTemplate(starter.templateCode, language).userCode : DEFAULT_USER_TEMPLATES[language]);
    };

    // Run shows its result in the bottom console; Submit in the question panel's Result tab
    const runOrSubmit = (mode) => {
      if (mode === 'SUBMIT') {
        setSubmitTabOpen(true);
        setActiveTab('result');
      } else {
        setConsoleOpen(true);
      }
      handleRunOrSubmit(mode);
    };


    return (
      <ArenaShell
        activeNav="rooms"
        workspaceRef={workspaceRef}
        leftWidth={leftWidth}
        onStartHorizontalDrag={startHorizontalDrag}
        headerLeft={
          <>
            <Link
              href="/dashboard"
              aria-label="Back to dashboard"
              title="Back to dashboard"
              className="w-8 h-8 -ml-1.5 shrink-0 inline-flex items-center justify-center rounded-md text-[#A3A7B1] hover:text-[#3F4452] hover:bg-[#F6F7F9]"
            >
              <Icon name="arrowLeft" size={18} strokeWidth={1.6} />
            </Link>
            <h1 className="text-[21px] font-bold tracking-[-0.02em] text-[#0B0D14] truncate max-w-[360px]">{room.roomName || 'Contest'}</h1>
            {activeContestProblem?.difficulty && <DifficultyPill value={activeContestProblem.difficulty} />}
            {room.mode && <DifficultyPill value={room.mode} />}
            <span className="hidden sm:inline text-[14.5px] text-[#9AA0AE] whitespace-nowrap">
              {members.length} {members.length === 1 ? 'Player' : 'Players'}
              {battleHostName && <> · hosted by <span className="font-medium text-[#C98A00]">{battleHostName}</span></>}
            </span>
          </>
        }
        headerRight={
          <>
            <div className="hidden md:flex -space-x-2 mr-2">
              {stackMembers.map((m) => (
                <span key={m.userId} className="relative" title={`${m.displayName || m.username}${m.userId === room.adminId ? ' (host)' : ''}`}>
                  <Avatar name={m.displayName || m.username} avatar={m.avatarKey} size="md" plain className={m.userId === room.adminId ? 'ring-2 ring-[#F5B82E]' : 'ring-2 ring-white'} />
                  {m.userId === room.adminId && (
                    <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 text-[11px] leading-none" aria-label="Host">👑</span>
                  )}
                </span>
              ))}
              {extraMembers > 0 && (
                <span className="w-9 h-9 rounded-full ring-2 ring-white bg-[#E6F8F4] text-[14px] font-semibold text-[#22B39B] inline-flex items-center justify-center">
                  +{extraMembers}
                </span>
              )}
            </div>
            <TimerPill time={timeLeft} urgent={timerUrgent} />
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="More options"
                className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#5D6375] hover:text-[#10131F] hover:bg-[#F6F7F9] cursor-pointer"
              >
                <Icon name="more" size={18} />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-10 z-40 w-56 rounded-lg border border-[#E4E7EC] bg-white shadow-[0_8px_24px_rgba(16,19,31,0.08)] p-1 text-[14.5px]">
                    {isTeamMode && myTeam && (
                      <div className="px-3 py-2 text-[#9AA0AE] border-b border-[#EFF1F4] mb-1">
                        Squad <span className="font-medium text-[#1E2130]">{myTeam.name}</span>
                      </div>
                    )}
                    <Link href="/dashboard" className="flex items-center gap-2 px-3 h-9 rounded-md text-[#3F4452] hover:bg-[#F6F7F9]">
                      <Icon name="grid" size={15} strokeWidth={1.6} className="text-[#A3A7B1]" />
                      Back to dashboard
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        handleLeaveRoom();
                      }}
                      className="w-full flex items-center gap-2 px-3 h-9 rounded-md text-[#EC4B67] hover:bg-[#FDEDEF] cursor-pointer"
                    >
                      <Icon name="logout" size={15} strokeWidth={1.6} />
                      {snapshot?.room?.adminId === user?.id ? 'End contest & leave' : 'Leave room'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        }
        questTabs={
          <>
            <PanelTab active={activeTab === 'problem'} onClick={() => setActiveTab('problem')}>
              Problem
            </PanelTab>
            <PanelTab active={activeTab === 'submissions'} onClick={() => setActiveTab('submissions')}>
              Submissions
            </PanelTab>
            {submitTabOpen && (
              <span className="inline-flex items-center">
                <PanelTab active={activeTab === 'result'} onClick={() => setActiveTab('result')}>
                  <SubmissionTabLabel submissionResult={submitResult} executing={executingHere && executingMode === 'SUBMIT'} />
                </PanelTab>
                <button
                  type="button"
                  aria-label="Close result"
                  onClick={() => {
                    setSubmitTabOpen(false);
                    if (activeTab === 'result') setActiveTab('problem');
                  }}
                  className="w-6 h-6 -ml-1 inline-flex items-center justify-center rounded text-[#B4B8C1] hover:text-[#3F4452] hover:bg-[#F6F7F9] cursor-pointer"
                >
                  <Icon name="close" size={13} strokeWidth={1.8} />
                </button>
              </span>
            )}
            <PanelTab active={activeTab === 'leaderboard'} onClick={() => setActiveTab('leaderboard')}>
              Leaderboard
            </PanelTab>
          </>
        }
        questContent={
          <>
            {activeTab === 'problem' && (
              <ProblemStatement
                problem={activeContestProblem}
                index={activeContestProblemIndex}
                total={contestProblems.length}
                onPrev={() => setActiveContestProblemIndex((prev) => Math.max(0, prev - 1))}
                onNext={() => setActiveContestProblemIndex((prev) => Math.min(contestProblems.length - 1, prev + 1))}
              />
            )}

            {activeTab === 'result' && submitTabOpen && (
              <ResultPanel
                submissionResult={submitResult}
                executing={executingHere && executingMode === 'SUBMIT'}
                className="px-5 py-4"
              />
            )}

            {activeTab === 'submissions' && (
              <SubmissionList
                submissions={roomSubmissions.filter((sub) => sub.problemId === activeProblemId)}
                showUser
                emptyText="No submissions for this problem yet. They show up here live."
              />
            )}

            {activeTab === 'leaderboard' && (
              <div className="px-5 py-4">
                <div className="flex items-center justify-between py-2">
                  <span className="text-[12.5px] text-[#9AA0AE]">Live standings</span>
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#EC4B67]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#EC4B67] animate-blink" />
                    LIVE
                  </span>
                </div>
                {leaderboardScores.length === 0 ? (
                  <p className="py-12 text-center text-[14.5px] text-[#9AA0AE]">No scores yet. The first accepted solution takes the top spot.</p>
                ) : (
                  <ul>
                    {leaderboardScores.map((row, idx) => {
                      const isMe = row.userId === user?.id || (isTeamMode && row.teamId === myTeam?.id);
                      const name = row.username || row.teamName || 'Participant';
                      const isHostRow = row.userId ? row.userId === room.adminId : Boolean(row.teamId && row.teamId === hostTeamId);
                      return (
                        <li
                          key={row.userId || row.teamId || idx}
                          className={`flex items-center gap-3 px-2 py-2.5 border-t border-[#EFF1F4] ${isMe ? 'bg-[#F7FAFF]' : ''}`}
                        >
                          <span className={`w-5 text-[14px] font-medium tabular-nums ${idx === 0 ? 'text-[#F2845F]' : 'text-[#A3A7B1]'}`}>{idx + 1}</span>
                          <Avatar name={name} size="xs" plain />
                          <span className="flex-1 min-w-0 text-[14px] font-medium text-[#1E2130] truncate">
                            {name}
                            {isMe && <span className="ml-1.5 text-[12px] font-normal text-[#0866FF]">(you)</span>}
                            {isHostRow && <span className="ml-1.5 h-[18px] px-1.5 inline-flex items-center rounded bg-[#FFF6E0] text-[10.5px] font-semibold uppercase text-[#C98A00] align-middle">Host</span>}
                          </span>
                          <span className="text-[14px] font-semibold text-[#1E2130] tabular-nums">{row.score || 0}</span>
                          <span className="text-[12px] text-[#A3A7B1]">pts</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </>
        }
        editorTabs={
          <>
            <PanelTab active>Me</PanelTab>
            {teammates.map((m) => (
              <PanelTab key={m.userId}>
                <Avatar name={m.displayName || m.username} avatar={m.avatarKey} size="xs" plain />
                {m.displayName || m.username}
                {m.userId === room.adminId && <span className="ml-1.5 h-[18px] px-1.5 inline-flex items-center rounded bg-[#FFF6E0] text-[10.5px] font-semibold uppercase text-[#C98A00] align-middle">Host</span>}
              </PanelTab>
            ))}
          </>
        }
        editor={
          <>
            <CodeEditor
              value={userCode}
              onChange={updateCode}
              onRun={() => runOrSubmit('RUN')}
              language={language}
              disabled={executing}
            />
          </>
        }
        consoleSlot={
          consoleOpen && (
            <>
              <ResizeHandle direction="horizontal" onMouseDown={startVerticalDrag} />
              <div className="ws-card shrink-0">
                <TestCaseConsole
                  key={activeProblemId || 'none'}
                  sampleCases={activeContestProblem?.sampleTestCases || []}
                  submissionResult={runResult}
                  executing={executingHere && executingMode === 'RUN'}
                  onRun={() => runOrSubmit('RUN')}
                  onSubmit={() => runOrSubmit('SUBMIT')}
                  disabled={executing || !activeContestProblem}
                  height={bottomHeight}
                  showActions={false}
                  onClose={() => setConsoleOpen(false)}
                />
              </div>
            </>
          )
        }
        toolbar={
          <EditorToolbar
            language={language}
            onLanguageChange={handleLanguageChange}
            onReset={handleResetCode}
            onFormat={() => updateCode(tidyCode(userCode))}
            consoleOpen={consoleOpen}
            onToggleConsole={() => setConsoleOpen((v) => !v)}
            onRun={() => runOrSubmit('RUN')}
            onSubmit={() => runOrSubmit('SUBMIT')}
            note={codeCache[language]?.hiddenWrapper ? 'Input/output handling is hidden. Just write the solution.' : null}
            executing={executing}
            disabled={!activeContestProblem}
          />
        }
      />
    );
  }

  // =========================================================================
  // VIEW B: CONTEST FINISHED (FINAL RESULTS SCOREBOARD)
  // =========================================================================
  if (isContestEnded) {
    const standings = finalResults?.standings?.length ? finalResults.standings : leaderboardScores;
    const awards = finalResults?.awards || [];
    const top = standings.slice(0, 3);
    const rest = standings.slice(3);
    const podiumOrder = [1, 0, 2].filter((i) => top[i]);
    const podiumStyle = {
      0: { h: 'h-40', bg: 'bg-sun', label: '1ST', crown: true },
      1: { h: 'h-28', bg: 'bg-sky', label: '2ND' },
      2: { h: 'h-20', bg: 'bg-tangerine', label: '3RD' },
    };
    const nameOfRow = (row) => row.username || row.teamName || 'Participant';
    const myIdx = standings.findIndex((r) => r.userId === user?.id || (isTeamMode && r.teamId === myTeam?.id));

    const medal = (i) =>
      i === 0 ? 'bg-[#FFF6E0] text-[#C98A00]' : i === 1 ? 'bg-[#F2F4F7] text-[#5D6375]' : i === 2 ? 'bg-[#FFF0EA] text-[#D97F3F]' : 'text-[#9AA0AE]';

    return (
      <PageShell active="rooms" title={room.roomName || 'Contest'} subtitle="Results">
        <div className="max-w-[960px] mx-auto px-6 py-7 space-y-6">
          {/* Summary banner */}
          <section className="rounded-xl bg-[#F3F7FF] px-6 py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-[22px] font-bold tracking-[-0.02em] text-[#10131F]">Contest finished</h2>
              <p className="mt-1 text-[14.5px] text-[#6B7280]">
                {myIdx >= 0
                  ? myIdx === 0
                    ? 'You finished first. Well played! 👑'
                    : `You finished #${myIdx + 1}. Ready for a rematch?`
                  : `${room.roomName || 'This contest'} is complete.`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link href="/dashboard" className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md bg-[#0866FF] text-white text-[14px] font-medium hover:bg-[#0657D9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                Back to dashboard
              </Link>
              <Link href="/problems" className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md bg-[#F2F6FF] text-[#2F6BED] text-[14px] font-medium hover:bg-[#E6EEFF] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
                Practice
              </Link>
            </div>
          </section>

          {finalResults && (
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: 'Submissions', value: finalResults.totalSubmissions },
                { label: 'Accepted', value: finalResults.acceptedSubmissions },
                { label: 'Problems', value: finalResults.problemCount },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-[#E6EAF0] bg-white px-5 py-4">
                  <div className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">{stat.label}</div>
                  <div className="mt-1 text-[26px] font-semibold text-[#10131F] tabular-nums">{stat.value}</div>
                </div>
              ))}
            </div>
          )}

          {(finalResults?.roomId || room.id) && (
            <AiRecap roomId={finalResults?.roomId || room.id} currentUserId={user?.id} />
          )}

          {awards.length > 0 && (
            <section>
              <h3 className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E] mb-3">Awards</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {awards.map((a) => (
                  <div key={a.key} className="rounded-xl border border-[#E6EAF0] bg-white px-5 py-4">
                    <div className="text-[12.5px] text-[#9AA0AE]">{a.value}</div>
                    <div className="mt-0.5 font-heading text-[16.5px] font-bold tracking-[-0.01em] text-[#10131F]">{a.title}</div>
                    <div className="mt-3 flex items-center gap-2">
                      <Avatar name={a.username || '?'} size="xs" plain />
                      <span className="text-[14px] font-medium text-[#3F4452] truncate">
                        {a.username}
                        {a.userId === user?.id && ' (you)'}
                      </span>
                    </div>
                    <p className="mt-2 text-[13px] leading-snug text-[#6B7280]">{a.description}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E] mb-3">Final standings</h3>
            {standings.length === 0 ? (
              <div className="rounded-xl border border-[#E6EAF0] bg-white px-6 py-10 text-center">
                <p className="font-heading text-[16.5px] font-bold tracking-[-0.01em] text-[#10131F]">No scores this time</p>
                <p className="mt-1 text-[14px] text-[#6B7280]">Nobody landed a passing submission.</p>
              </div>
            ) : (
              <ul className="rounded-xl border border-[#E6EAF0] bg-white divide-y divide-[#EEF1F5] overflow-hidden">
                {standings.map((row, i) => {
                  const isMe = row.userId === user?.id || (isTeamMode && row.teamId === myTeam?.id);
                  return (
                    <li key={row.userId || row.teamId || i} className={`flex items-center gap-4 px-5 py-3.5 ${isMe ? 'bg-[#F7FAFF]' : ''}`}>
                      <span className={`w-8 h-8 shrink-0 rounded-full inline-flex items-center justify-center text-[13.5px] font-semibold tabular-nums ${medal(i)}`}>
                        {i + 1}
                      </span>
                      <Avatar name={nameOfRow(row)} size="sm" plain />
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-medium text-[#10131F] truncate">
                          {nameOfRow(row)}
                          {isMe && <span className="ml-2 text-[12px] font-medium text-[#2F6BED]">You</span>}
                        </div>
                        {row.members?.length > 0 && <div className="text-[12.5px] text-[#9AA0AE] truncate">{row.members.join(', ')}</div>}
                      </div>
                      <span className="hidden sm:inline text-[13px] text-[#9AA0AE] whitespace-nowrap">
                        {row.solvedCount || 0} solved · {row.attempts || 0} tries
                      </span>
                      <span className="w-16 text-right font-heading text-[16.5px] font-bold tracking-[-0.01em] text-[#10131F] tabular-nums">{row.score || 0}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </PageShell>
    );
  }

  // =========================================================================
  // VIEW C: ROOM LOBBY (WAITING STATUS)
  // =========================================================================
  const hostName = (members.find((m) => m.userId === room.adminId)?.displayName || members.find((m) => m.userId === room.adminId)?.username) || room.adminUsername || 'the host';
  const capacity = isTeamMode ? (room.maxTeams || 0) * 4 : room.maxPlayers;
  const unassigned = members.filter((m) => !m.teamId);
  const nameOf = (uid) => (members.find((m) => m.userId === uid)?.displayName || members.find((m) => m.userId === uid)?.username) || 'Leader';

  const tag = (text, tone) => (
    <span className={`h-5 px-1.5 inline-flex items-center rounded text-[11px] font-medium uppercase ${tone}`}>{text}</span>
  );
  const hostTag = 'bg-[#FFF6E0] text-[#C98A00]';
  const youTag = 'border border-[#E4E7EC] bg-[#F9FAFB] text-[#5D6375]';
  const teamOf = (m) => teams.find((t) => t.id === m.teamId);
  const selectedPlayer = members.find((m) => m.userId === selectedPlayerId) || null;
  const selectedTeam = teams.find((t) => t.id === selectedTeamId) || null;

  return (
    <div className="ws-font h-full w-full flex bg-white text-[#10131F] antialiased">
      <IconRail active="rooms" />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header */}
        <header className="h-16 shrink-0 border-b border-[#EEF1F5] px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-[25px] font-bold tracking-[-0.025em] text-[#0B0D14] truncate">{room.roomName || 'Contest room'}</h1>
            {tag(isTeamMode ? 'Squads' : 'Solo', 'bg-[#F2F6FF] text-[#2F6BED]')}
            {tag('Lobby', 'bg-[#E6F8F4] text-[#22B39B]')}
          </div>
          <ProfileMenu />
        </header>

        <div className="flex-1 min-h-0 flex">
          {/* Left: squads (team mode) or players (solo) */}
          <aside className="hidden lg:flex w-[240px] shrink-0 bg-[#FDFDFE] border-r border-[#EEF1F5] flex-col overflow-y-auto question-scrollbar">
            <div className="px-3 pt-6 pb-6 space-y-7">
              {isTeamMode ? (
                <>
                  <div>
                    <div className="flex items-center justify-between pr-1 mb-2">
                      <div className="px-3 font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">
                        Squads <span className="ml-1 font-medium text-[#9AA0AE] normal-case tracking-normal">{teams.length}/{room.maxTeams || '∞'}</span>
                      </div>
                      {!isInTeam && (
                        <button
                          type="button"
                          onClick={() => {
                            setNewTeamName('');
                            setTeamError('');
                            setShowCreateTeamModal(true);
                          }}
                          aria-label="New squad"
                          title="New squad"
                          className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-[#F2F6FF] text-[#2F6BED] hover:bg-[#E6EEFF] cursor-pointer"
                        >
                          <Icon name="plus" size={14} strokeWidth={2.2} />
                        </button>
                      )}
                    </div>
                    {teams.length === 0 ? (
                      <p className="px-3 text-[13.5px] text-[#9AA0AE]">No squads yet.</p>
                    ) : (
                      <div className="space-y-0.5">
                        {teams.map((t) => {
                          const mine = t.members?.some((m) => m.userId === user?.id);
                          const count = t.members?.length || 0;
                          return (
                            <button key={t.id} type="button" onClick={() => setSelectedTeamId(t.id)} className={`w-full h-9 px-3 rounded-md inline-flex items-center gap-2 text-[15px] text-left cursor-pointer transition-colors ${mine ? 'bg-[#EAF2FF] text-[#0866FF]' : 'text-[#5D6375] hover:bg-[#F6F7F9] hover:text-[#10131F]'}`}>
                              <Icon name="users" size={16} strokeWidth={1.7} className={mine ? 'text-[#0866FF] shrink-0' : 'text-[#A3A7B1] shrink-0'} />
                              <span className="truncate">{t.name}</span>
                              <span className={`ml-auto text-[12px] tabular-nums ${count >= 4 ? 'text-[#22B39B]' : 'text-[#9AA0AE]'}`}>{count}/4</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="px-3 mb-2 font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">
                      Without a squad <span className="ml-1 font-medium text-[#9AA0AE] normal-case tracking-normal">{unassigned.length}</span>
                    </div>
                    {unassigned.length === 0 ? (
                      <p className="px-3 text-[13.5px] text-[#9AA0AE]">Everyone has a squad.</p>
                    ) : (
                      <div className="space-y-0.5">
                        {unassigned.map((m) => (
                          <button key={m.userId} type="button" onClick={() => setSelectedPlayerId(m.userId)} className={`w-full h-9 px-3 rounded-md inline-flex items-center gap-2 text-[15px] text-left cursor-pointer transition-colors ${false ? 'bg-[#EAF2FF] text-[#0866FF]' : 'text-[#5D6375] hover:bg-[#F6F7F9] hover:text-[#10131F]'}`}>
                            <Avatar name={m.displayName || m.username} avatar={m.avatarKey} size="xs" plain />
                            <span className="truncate">{m.displayName || m.username}</span>
                            {m.userId === user?.id && <span className="ml-auto text-[12px] text-[#9AA0AE]">you</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div>
                  <div className="px-3 mb-2 font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">
                    Players <span className="ml-1 font-medium text-[#9AA0AE] normal-case tracking-normal">{members.length}/{room.maxPlayers}</span>
                  </div>
                  <div className="space-y-0.5">
                    {members.map((m) => (
                      <button key={m.userId} type="button" onClick={() => setSelectedPlayerId(m.userId)} className={`w-full h-9 px-3 rounded-md inline-flex items-center gap-2 text-[15px] text-left cursor-pointer transition-colors ${m.userId === user?.id ? 'bg-[#EAF2FF] text-[#0866FF]' : 'text-[#5D6375] hover:bg-[#F6F7F9] hover:text-[#10131F]'}`}>
                        <Avatar name={m.displayName || m.username} avatar={m.avatarKey} size="xs" plain />
                        <span className="truncate">{m.displayName || m.username}</span>
                        {m.userId === room.adminId && <span className="ml-auto text-[11px] font-medium uppercase text-[#C98A00]">Host</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Centre: room chat */}
          {room.id ? (
            <GlobalChat
              user={user}
              roomId={room.id}
              hostId={room.adminId}
              title="Room chat"
              subtitle={isAdmin ? 'You’re the host · start when everyone is ready' : `Waiting for ${hostName} to start`}
            />
          ) : (
            <div className="flex-1" />
          )}

          {/* Right: room details + all players */}
          <aside className="hidden md:flex w-[300px] lg:w-[320px] shrink-0 border-l border-[#EEF1F5] flex-col overflow-y-auto question-scrollbar">
            <div className="p-6 space-y-7">
              {error && (
                <div className="rounded-lg border border-[#F8DCE1] bg-[#FDF6F7] px-3.5 py-2.5 text-[13.5px] text-[#B4344C]">{error}</div>
              )}

              {/* Room details — same style as the dashboard's Practice card */}
              <section className="relative overflow-hidden rounded-xl bg-[#F3F7FF] px-6 py-6">
                <span className="pointer-events-none absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/55" />
                <span className="pointer-events-none absolute right-2 top-2">
                  <Sticker name="trophy" size={96} tilt={10} />
                </span>
                <div className="relative">
                  <h2 className="text-[21px] font-bold tracking-[-0.02em] text-[#10131F]">Room details</h2>
                  <p className="mt-1.5 text-[14px] leading-snug text-[#6B7280] max-w-[160px]">
                    {isTeamMode ? 'Squads of 4' : 'Solo'} · {room.durationMinutes || 30} min contest
                  </p>

                  {isAdmin && room.roomCode && (
                    <div className="mt-5 rounded-lg bg-white border border-white/80 shadow-[0_4px_14px_rgba(8,102,255,0.08)] px-4 py-3">
                      <div className="text-[12px] text-[#9AA0AE]">Room code · only you can see it</div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="font-mono text-[22px] tracking-[0.16em] text-[#10131F]">{room.roomCode}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(room.roomCode, 'room')}
                          className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md bg-[#0866FF] text-white text-[13px] font-medium hover:bg-[#0657D9] cursor-pointer"
                        >
                          <Icon name="copy" size={13} strokeWidth={1.8} />
                          Copy
                        </button>
                      </div>
                    </div>
                  )}

                  <dl className="mt-4 grid grid-cols-2 gap-2">
                    {[
                      { label: 'Mode', value: isTeamMode ? 'Squads' : 'Solo' },
                      { label: 'Players', value: `${members.length}/${capacity}` },
                      { label: 'Duration', value: `${room.durationMinutes || 30} min` },
                      { label: 'Host', value: hostName },
                    ].map((row) => (
                      <div key={row.label} className="rounded-lg bg-white/80 px-3 py-2.5 min-w-0">
                        <dt className="text-[12px] text-[#9AA0AE]">{row.label}</dt>
                        <dd className="mt-0.5 font-heading text-[15px] font-bold text-[#10131F] truncate tabular-nums">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </section>

              {isAdmin ? (
                <section className="relative overflow-hidden rounded-xl border border-[#E3E1FA] bg-gradient-to-br from-[#F5F3FF] via-[#F3F6FF] to-[#EEF4FF] px-5 py-5 shadow-[0_4px_14px_rgba(79,70,229,0.06)]">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(#D9DDF8_1px,transparent_1px)] [background-size:14px_14px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
                  <div className="relative space-y-2">
                    <button type="button" onClick={handleStartContest} disabled={actionLoading} className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0866FF] text-white text-[14px] font-semibold hover:bg-[#0657D9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer w-full shadow-[0_4px_12px_rgba(8,102,255,0.22)]">
                      <Icon name="play" size={13} />
                      {actionLoading ? 'Starting…' : 'Start contest'}
                    </button>
                    <button type="button" onClick={() => setShowProblemSelector(true)} className="h-10 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white text-[#2F6BED] text-[14px] font-medium hover:bg-[#F7FAFF] cursor-pointer w-full shadow-[0_1px_3px_rgba(16,19,31,0.06)]">
                      <Icon name="fileCode" size={15} strokeWidth={1.8} />
                      Pick problems
                    </button>
                  </div>
                  <div className="relative mt-4 pt-3 border-t border-[#E3E1FA]">
                    <button type="button" onClick={handleCloseRoom} disabled={actionLoading} className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-lg text-[#EC4B67] text-[13.5px] font-medium hover:bg-[#FDEDEF] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer w-full">
                      <Icon name="close" size={13} strokeWidth={2} />
                      Close room
                    </button>
                  </div>
                </section>
              ) : (
                <button type="button" onClick={handleLeaveRoom} className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-md text-[#EC4B67] text-[14px] font-medium hover:bg-[#FDEDEF] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer w-full border border-[#F8DCE1]">
                  Leave room
                </button>
              )}

              <section className="rounded-xl border border-[#E6EAF0] bg-white px-5 py-5 shadow-[0_4px_14px_rgba(16,19,31,0.04)]">
                <h3 className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E] mb-4">
                  All players <span className="ml-1 font-medium text-[#9AA0AE] normal-case tracking-normal">{members.length}</span>
                </h3>
                <ul className="space-y-3.5">
                  {members.map((m) => (
                    <li key={m.userId}>
                      <button type="button" onClick={() => setSelectedPlayerId(m.userId)} className="w-full flex items-center gap-3 text-left rounded-md -mx-2 px-2 py-1 hover:bg-[#F6F7F9] cursor-pointer">
                        <span className="relative shrink-0">
                          <Avatar name={m.displayName || m.username} avatar={m.avatarKey} size="md" plain />
                          <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-[#22C55E] ring-2 ring-white" />
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="font-heading text-[14.5px] font-semibold text-[#10131F] truncate">{m.displayName || m.username}</span>
                            {m.userId === room.adminId && tag('Host', hostTag)}
                            {m.userId === user?.id && tag('You', youTag)}
                          </span>
                          <span className="block text-[13px] text-[#9AA0AE] truncate">
                            {isTeamMode ? teamOf(m)?.name || 'No squad' : 'Ready'}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </aside>
        </div>
      </div>

      {/* MODAL: Player details */}
      <Modal isOpen={Boolean(selectedPlayer)} onClose={() => setSelectedPlayerId(null)} title="Player" maxWidth="max-w-sm">
        {selectedPlayer && (
          <div className="flex flex-col items-center text-center">
            <span className="relative">
              <Avatar name={selectedPlayer.displayName || selectedPlayer.username} avatar={selectedPlayer.avatarKey} size="xl" plain />
              <span className="absolute right-0 bottom-0 w-4 h-4 rounded-full bg-[#22C55E] ring-[3px] ring-white" />
            </span>
            <div className="mt-3 text-[19px] font-bold tracking-[-0.015em] text-[#10131F]">{selectedPlayer.displayName || selectedPlayer.username}</div>
            <div className="mt-1.5 flex items-center gap-1.5">
              {selectedPlayer.userId === room.adminId && tag('Host', hostTag)}
              {selectedPlayer.userId === user?.id && tag('You', youTag)}
              {tag('In lobby', 'bg-[#E6F8F4] text-[#22B39B]')}
            </div>
            <dl className="mt-5 w-full space-y-2 text-[14px] border-t border-[#EEF1F5] pt-4 text-left">
              <div className="flex justify-between gap-3">
                <dt className="text-[#9AA0AE]">Role</dt>
                <dd className="text-[#10131F] font-medium">{selectedPlayer.userId === room.adminId ? 'Host' : 'Player'}</dd>
              </div>
              {isTeamMode && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#9AA0AE]">Squad</dt>
                  <dd className="text-[#10131F] font-medium truncate">{teamOf(selectedPlayer)?.name || 'No squad yet'}</dd>
                </div>
              )}
              {selectedPlayer.joinedAt && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#9AA0AE]">Joined</dt>
                  <dd className="text-[#10131F] font-medium">
                    {new Date(selectedPlayer.joinedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </dd>
                </div>
              )}
            </dl>
            {isAdmin && selectedPlayer.userId !== user?.id && (
              <button
                type="button"
                onClick={() => {
                  const id = selectedPlayer.userId;
                  setSelectedPlayerId(null);
                  handleKickUser(id);
                }}
                className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-md text-[#EC4B67] text-[14px] font-medium hover:bg-[#FDEDEF] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer mt-5 w-full border border-[#F8DCE1]"
              >
                Remove from room
              </button>
            )}
          </div>
        )}
      </Modal>

      {/* MODAL: Squad details */}
      <Modal
        isOpen={Boolean(selectedTeam)}
        onClose={() => setSelectedTeamId(null)}
        title={selectedTeam ? selectedTeam.name : 'Squad'}
        description={selectedTeam ? `Captain: ${nameOf(selectedTeam.leaderId)} · ${selectedTeam.members?.length || 0}/4 players` : ''}
      >
        {selectedTeam &&
          (() => {
            const t = selectedTeam;
            const isMember = t.members?.some((m) => m.userId === user?.id);
            const isLeader = t.leaderId === user?.id;
            const count = t.members?.length || 0;
            const isFull = count >= 4;
            return (
              <div className="space-y-5">
                {(isLeader || isAdmin) && t.teamCode && (
                  <div className="h-12 rounded-lg bg-[#F9FAFB] border border-[#EEF1F5] px-4 flex items-center justify-between gap-2">
                    <span className="text-[13px] text-[#9AA0AE]">Squad code</span>
                    <span className="font-mono text-[18px] tracking-[0.16em] text-[#10131F]">{t.teamCode}</span>
                    <button onClick={() => copyToClipboard(t.teamCode, 'team')} className="text-[13.5px] font-medium text-[#2F6BED] hover:underline cursor-pointer">
                      {copiedTeamCode === t.teamCode ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                <div>
                  <div className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E] mb-2">Members</div>
                  <ul className="rounded-lg border border-[#EEF1F5] divide-y divide-[#EEF1F5]">
                    {(t.members || []).map((m) => (
                      <li key={m.userId} className="px-3.5 py-2.5 flex items-center gap-3">
                        <Avatar name={m.displayName || m.username} avatar={m.avatarKey} size="sm" plain />
                        <span className="flex-1 min-w-0 flex items-center gap-2">
                          <span className="font-heading text-[14.5px] font-semibold text-[#10131F] truncate">{m.displayName || m.username}</span>
                          {m.userId === t.leaderId && tag('Captain', hostTag)}
                          {m.userId === user?.id && tag('You', youTag)}
                        </span>
                        {(isAdmin || isLeader) && m.userId !== t.leaderId && (
                          <button onClick={() => handleKickTeamMember(t.id, m.userId)} className="text-[13px] text-[#EC4B67] hover:underline cursor-pointer">
                            Remove
                          </button>
                        )}
                      </li>
                    ))}
                    {Array.from({ length: Math.max(0, 4 - count) }).map((_, i) => (
                      <li key={`open-${i}`} className="px-3.5 py-2.5 flex items-center gap-3 text-[14px] text-[#B4B8C1]">
                        <span className="w-8 h-8 rounded-full border border-dashed border-[#D5D9E0] inline-flex items-center justify-center">
                          <Icon name="plus" size={13} strokeWidth={2} />
                        </span>
                        Open seat
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {(isAdmin || isLeader) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTeamId(null);
                        handleDeleteTeam(t.id);
                      }}
                      className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-md text-[#EC4B67] text-[14px] font-medium hover:bg-[#FDEDEF] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Disband
                    </button>
                  )}
                  {isMember && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTeamId(null);
                        handleLeaveTeam(t.id);
                      }}
                      className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-md border border-[#E4E7EC] text-[#3F4452] text-[14px] font-medium hover:bg-[#F6F7F9] cursor-pointer"
                    >
                      {isLeader ? 'Step down' : 'Leave squad'}
                    </button>
                  )}
                  {!isInTeam && !isFull && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTeamId(null);
                        setModalTargetTeam(t);
                        setModalTeamCode('');
                        setModalTeamError('');
                      }}
                      className="h-9 px-4 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0866FF] text-white text-[14px] font-medium hover:bg-[#0657D9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      Join squad
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
      </Modal>

      {/* MODAL: Create Team */}
      <Modal
        isOpen={showCreateTeamModal}
        onClose={() => setShowCreateTeamModal(false)}
        title="Start a new squad"
        description="Pick a name your rivals will remember."
        sticker="heart"
      >
        <form onSubmit={handleCreateTeam} className="space-y-4">
          {teamError && (
            <div className="px-3 py-2.5 rounded-lg border border-[#F8DCE1] bg-[#FDF6F7] text-[13.5px] text-[#B4344C]">
              {teamError}
            </div>
          )}
          <Input
            label="Squad name"
            hint="3–30 characters. Bonus points for puns."
            required
            minLength={3}
            maxLength={30}
            placeholder="e.g. The Null Pointers"
            value={newTeamName}
            onChange={(e) => setNewTeamName(e.target.value)}
          />
          <div className="flex items-center justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowCreateTeamModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={actionLoading}>
              {actionLoading ? 'Assembling…' : 'Assemble!'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Join Team with Code */}
      <Modal
        isOpen={Boolean(modalTargetTeam)}
        onClose={() => setModalTargetTeam(null)}
        title={`Join ${modalTargetTeam?.name || 'squad'}`}
        description="Ask the captain for the 6-character squad code."
        sticker="code"
      >
        <form onSubmit={handleSubmitModalJoin} className="space-y-4">
          {modalTeamError && (
            <div className="px-3 py-2.5 rounded-lg border border-[#F8DCE1] bg-[#FDF6F7] text-[13.5px] text-[#B4344C]">
              {modalTeamError}
            </div>
          )}

          <Input
            label="Squad code"
            required
            maxLength={6}
            placeholder="e.g. T4KD82"
            value={modalTeamCode}
            onChange={(e) => setModalTeamCode(e.target.value.toUpperCase())}
          />

          <div className="flex items-center justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setModalTargetTeam(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={actionLoading || modalTeamCode.trim().length < 4}
            >
              {actionLoading ? 'Joining…' : 'Let me in!'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: Admin Configure Problems */}
      <Modal
        isOpen={showProblemSelector}
        onClose={() => setShowProblemSelector(false)}
        title="Pick the battle problems"
        description="Choose the puzzles everyone will race through."
        sticker="brain"
      >
        <div className="space-y-4">
          <div className="max-h-72 overflow-y-auto rounded-lg border border-[#E6EAF0] divide-y divide-[#EEF1F5] bg-white">
            {availableProblems.map((p) => {
              const isSelected = selectedProblemIds.includes(p.id);
              return (
                <label
                  key={p.id}
                  className={`flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer text-[14px] transition-colors ${isSelected ? 'bg-[#F2F6FF]' : 'hover:bg-[#F9FAFB]'}`}
                >
                  <div className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-[#0866FF] cursor-pointer"
                      checked={isSelected}
                      onChange={() => {
                        if (isSelected) {
                          setSelectedProblemIds((prev) => prev.filter((id) => id !== p.id));
                        } else {
                          setSelectedProblemIds((prev) => [...prev, p.id]);
                        }
                      }}
                    />
                    <span className="font-medium text-[#10131F]">{p.title}</span>
                  </div>
                  <span className="flex items-center gap-2 shrink-0"><Badge value={p.difficulty} /><span className="text-[12.5px] text-[#9AA0AE]">{p.points} pts</span></span>
                </label>
              );
            })}
          </div>
          <div className="flex items-center justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowProblemSelector(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={async () => {
                if (selectedProblemIds.length === 0) {
                  toast({ sticker: 'brain', tone: 'sun', title: 'Pick at least one problem', message: 'A contest with no problems is just a chat room.' });
                  return;
                }
                setActionLoading(true);
                try {
                  await roomsApi.selectProblems(roomId, { problemIds: selectedProblemIds });
                  setShowProblemSelector(false);
                  toast({ sticker: 'star', tone: 'mint', title: 'Problems locked in!', message: 'Hit start when everyone’s ready.' });
                } catch (err) {
                  toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t save the problems', message: err.message || 'Please try again.' });
                } finally {
                  setActionLoading(false);
                }
              }}
              disabled={actionLoading || selectedProblemIds.length === 0}
            >
              Lock them in ({selectedProblemIds.length})
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function RoomDetailsPage(props) {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-[14px] opacity-60">
          Loading contest room...
        </div>
      }
    >
      <RoomDetailsContent {...props} />
    </Suspense>
  );
}
