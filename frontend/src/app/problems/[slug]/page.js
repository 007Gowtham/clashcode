'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { problemsApi, submissionsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/fun/Toaster';
import { Sticker } from '@/components/fun/Sticker';
import { verdictToast } from '@/lib/funCopy';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import CodeEditor from '@/components/CodeEditor';
import ProblemStatement from '@/components/ProblemStatement';
import TestCaseConsole, { ResultPanel, SubmissionTabLabel } from '@/components/TestCaseConsole';
import { DifficultyPill, EditorToolbar, ElapsedTimer, HeaderMenu, PanelTab, ResizeHandle, tidyCode } from '@/components/EditorChrome';
import SubmissionList from '@/components/arena/SubmissionList';
import { ArenaShell } from '@/components/arena/ArenaShell';
import useResizableWorkspace from '@/hooks/useResizableWorkspace';

import { DEFAULT_USER_TEMPLATES, buildCodeCache, buildSource, splitTemplate } from '@/lib/starterCode';

function ProblemSolvingContent({ params }) {
  const resolvedParams = React.use(params);
  const slug = resolvedParams.slug;
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { toast, celebrate } = useToast();

  const [problem, setProblem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [language, setLanguage] = useState('PYTHON');
  const [userCode, setUserCode] = useState('');
  const [codeCache, setCodeCache] = useState({});

  const [executing, setExecuting] = useState(false);
  const [runResult, setRunResult] = useState(null); // latest Run (sample cases) -> bottom console
  const [submitResult, setSubmitResult] = useState(null); // latest Submit -> Result tab
  const [executingMode, setExecutingMode] = useState(null); // 'RUN' | 'SUBMIT' while judging
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [questTab, setQuestTab] = useState('problem'); // 'problem' | 'submissions' | 'result'
  const [mySubs, setMySubs] = useState([]);
  const [subsLoading, setSubsLoading] = useState(false);
  // Temporary submission tab (Pending → verdict); gone after a reload, like LeetCode
  const [submitTabOpen, setSubmitTabOpen] = useState(false);

  // Two-dimensional Resizable Workspace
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

  // Hidden imports + player code + hidden I/O wrapper
  const buildFullCode = useCallback(() => buildSource(codeCache[language], userCode), [codeCache, language, userCode]);

  const fetchProblem = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await problemsApi.getBySlug(slug);
      setProblem(data);

      const cache = buildCodeCache(data.starterCodes);
      setCodeCache(cache);

      const defaultLang = data.starterCodes?.[0]?.language || 'PYTHON';
      setLanguage(defaultLang);
      setUserCode(cache[defaultLang]?.userCode || DEFAULT_USER_TEMPLATES[defaultLang]);
    } catch (err) {
      setError(err.message || 'Problem not found');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    fetchProblem();
  }, [fetchProblem]);

  const handleLanguageChange = (newLang) => {
    setCodeCache((prev) => ({
      ...prev,
      [language]: { ...prev[language], userCode },
    }));
    setLanguage(newLang);
    setUserCode(codeCache[newLang]?.userCode || DEFAULT_USER_TEMPLATES[newLang]);
  };

  // Restore the original starter code for the current language
  const handleResetCode = () => {
    if (!confirm('Reset your code to the starter template?')) return;
    const starter = problem?.starterCodes?.find((sc) => sc.language === language);
    const fresh = starter ? splitTemplate(starter.templateCode, language).userCode : DEFAULT_USER_TEMPLATES[language];
    setUserCode(fresh);
  };

  // Run shows its result in the bottom console; Submit in the question panel's Result tab
  const runAndOpenConsole = (fn) => () => {
    setConsoleOpen(true);
    fn();
  };
  const submitToResultTab = (fn) => () => {
    setSubmitTabOpen(true);
    setQuestTab('result');
    fn();
  };

  // My full submissions for this problem (Submissions tab)
  const loadMySubs = useCallback(async () => {
    if (!problem) return;
    setSubsLoading(true);
    try {
      const page = await submissionsApi.getMySubmissions({ size: 50 });
      const rows = (page?.content || []).filter((sub) => sub.problemId === problem.id && sub.mode === 'SUBMIT');
      setMySubs(rows);
    } catch (err) {
      console.warn('Could not load submissions:', err);
    } finally {
      setSubsLoading(false);
    }
  }, [problem]);

  const openSubmissionsTab = () => {
    setQuestTab('submissions');
    loadMySubs();
  };


  const pollSubmission = useCallback(
    async (subId, mode) => {
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        try {
          const updated = await submissionsApi.get(subId);
          (mode === 'SUBMIT' ? setSubmitResult : setRunResult)(updated);
          if (updated.status === 'DONE') {
            // Sticker toast for the verdict (+ confetti on accepted submissions)
            const samples = updated.sampleResults || [];
            const t = verdictToast(
              updated.verdict,
              mode,
              samples.filter((s) => s.passed).length,
              samples.length || undefined
            );
            toast(t);
            if (t.celebrate) celebrate();
            if (mode === 'SUBMIT') loadMySubs();
            break;
          }
        } catch (err) {
          console.warn('Poll error:', err);
        }
      }
      setExecuting(false);
    },
    [toast, celebrate, loadMySubs]
  );

  const handleRunCode = async () => {
    if (!problem || executing) return;
    setExecuting(true);
    setExecutingMode('RUN');
    setError('');
    try {
      const initial = await submissionsApi.submit({
        problemId: problem.id,
        language,
        sourceCode: buildFullCode(),
        mode: 'RUN',
      });
      setRunResult(initial);
      pollSubmission(initial.id, 'RUN');
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Couldn’t run your code', message: err.message || 'Please try again.' });
      setExecuting(false);
    }
  };

  const handleSubmitCode = async () => {
    if (!problem || executing) return;
    setExecuting(true);
    setExecutingMode('SUBMIT');
    setError('');
    try {
      const initial = await submissionsApi.submit({
        problemId: problem.id,
        language,
        sourceCode: buildFullCode(),
        mode: 'SUBMIT',
      });
      setSubmitResult(initial);
      pollSubmission(initial.id, 'SUBMIT');
    } catch (err) {
      toast({ sticker: 'oof', tone: 'pink', title: 'Submission didn’t go through', message: err.message || 'Please try again.' });
      setExecuting(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 bg-dots">
        <Sticker name="coffee" size={72} animate="wiggle" />
        <span className="font-display text-[16px] font-bold text-muted">Fetching the puzzle…</span>
      </div>
    );
  }

  if (error && !problem) {
    return (
      <div className="h-full flex items-center justify-center p-4 bg-dots">
        <div className="max-w-sm w-full retro-card p-7 text-center">
          <Sticker name="ghost" size={80} tilt={-6} animate="float" />
          <p className="mt-3 font-display text-[20px] font-extrabold text-fg">This puzzle vanished!</p>
          <p className="mt-1 text-[13px] text-muted">{error}</p>
          <Link href="/problems" className="mt-5 inline-block">
            <Button variant="secondary" size="sm">
              <Icon name="arrowLeft" size={15} strokeWidth={2.4} />
              Back to problems
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const hasWrapper = Boolean(codeCache[language]?.hiddenWrapper);

  return (
    <ArenaShell
      activeNav="problems"
      workspaceRef={workspaceRef}
      leftWidth={leftWidth}
      onStartHorizontalDrag={startHorizontalDrag}
      headerLeft={
        <>
          <Link
            href="/problems"
            aria-label="Back to problem list"
            title="Back to problem list"
            className="w-8 h-8 -ml-1.5 shrink-0 inline-flex items-center justify-center rounded-md text-[#A3A7B1] hover:text-[#3F4452] hover:bg-[#F6F7F9]"
          >
            <Icon name="arrowLeft" size={18} strokeWidth={1.6} />
          </Link>
          <h1 className="text-[21px] font-bold tracking-[-0.02em] text-[#0B0D14] truncate max-w-[420px]">{problem.title}</h1>
          <DifficultyPill value={problem.difficulty} />
          <span className="hidden sm:inline text-[14.5px] text-[#9AA0AE] whitespace-nowrap ml-1">Practice mode</span>
        </>
      }
      headerRight={
        <>
          {user && (
            <span className="hidden md:inline-flex mr-1" title={user.username}>
              <Avatar name={user.displayName || user.username} avatar={user.avatarKey} size="sm" plain className="ring-2 ring-white" />
            </span>
          )}
          <ElapsedTimer />
          <HeaderMenu
            items={[
              { label: 'Problem list', icon: 'list', href: '/problems' },
              { label: 'Dashboard', icon: 'grid', href: '/dashboard' },
            ]}
          >
            {user && (
              <div className="px-3 py-2 text-[13px] text-[#9AA0AE] border-b border-[#EEF1F5] mb-1">
                Signed in as <span className="font-medium text-[#1E2130]">{user.username}</span>
              </div>
            )}
          </HeaderMenu>
        </>
      }
      questTabs={
        <>
          <PanelTab active={questTab === 'problem'} onClick={() => setQuestTab('problem')}>
            Problem
          </PanelTab>
          <PanelTab active={questTab === 'submissions'} onClick={openSubmissionsTab}>
            Submissions
          </PanelTab>
          {submitTabOpen && (
            <span className="inline-flex items-center">
              <PanelTab active={questTab === 'result'} onClick={() => setQuestTab('result')}>
                <SubmissionTabLabel submissionResult={submitResult} executing={executing && executingMode === 'SUBMIT'} />
              </PanelTab>
              <button
                type="button"
                aria-label="Close result"
                onClick={() => {
                  setSubmitTabOpen(false);
                  if (questTab === 'result') setQuestTab('problem');
                }}
                className="w-6 h-6 -ml-1 inline-flex items-center justify-center rounded text-[#B4B8C1] hover:text-[#3F4452] hover:bg-[#F6F7F9] cursor-pointer"
              >
                <Icon name="close" size={13} strokeWidth={1.8} />
              </button>
            </span>
          )}
        </>
      }
      questContent={
        questTab === 'problem' ? (
          <ProblemStatement problem={problem} />
        ) : questTab === 'result' && submitTabOpen ? (
          <ResultPanel
            submissionResult={submitResult}
            executing={executing && executingMode === 'SUBMIT'}
            className="px-5 py-4"
          />
        ) : (
          <SubmissionList
            submissions={mySubs}
            loading={subsLoading && mySubs.length === 0}
            emptyText="You haven’t submitted this problem yet."
            onSelect={(sub) => {
              setSubmitResult(sub);
              setSubmitTabOpen(true);
              setQuestTab('result');
            }}
          />
        )
      }
      editorTabs={<PanelTab active>Me</PanelTab>}
      editor={
        <>
          <CodeEditor
            value={userCode}
            onChange={setUserCode}
            onRun={runAndOpenConsole(handleRunCode)}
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
                sampleCases={problem.sampleTestCases || []}
                submissionResult={runResult}
                executing={executing && executingMode === 'RUN'}
                onRun={handleRunCode}
                onSubmit={handleSubmitCode}
                disabled={executing || !problem}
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
          onFormat={() => setUserCode((c) => tidyCode(c))}
          consoleOpen={consoleOpen}
          onToggleConsole={() => setConsoleOpen((v) => !v)}
          onRun={runAndOpenConsole(handleRunCode)}
          onSubmit={submitToResultTab(handleSubmitCode)}
          note={hasWrapper ? 'Input/output handling is hidden. Just write the solution.' : null}
          executing={executing}
          disabled={!problem}
        />
      }
    />
  );
}

export default function ProblemSolvingPage(props) {
  return (
    <Suspense fallback={<div className="p-8 text-center text-[14px]">Loading problem...</div>}>
      <ProblemSolvingContent {...props} />
    </Suspense>
  );
}
