'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { WAIT_LINES, formatRuntime, formatMemory, speedLabel, memoryLabel } from '@/lib/funCopy';

/** Stat card: value + optional "beats X%" bar. */
function StatTile({ label, value, percentile, fun }) {
  return (
    <div className="rounded-lg border border-[#EFF1F4] px-3.5 py-3">
      <div className="text-[12.5px] text-[#9AA0AE]">{label}</div>
      <div className="mt-0.5 text-[20px] font-semibold text-[#10131F] leading-tight tabular-nums">{value}</div>
      {percentile != null && (
        <>
          <div className="mt-2 h-1.5 rounded-full bg-[#EFF1F4] overflow-hidden">
            <div className="h-full rounded-full bg-[#0866FF]" style={{ width: `${Math.max(4, percentile)}%` }} />
          </div>
          <div className="mt-1.5 text-[12.5px] text-[#9AA0AE] leading-snug">
            Beats <span className="font-medium text-[#3F4452]">{percentile}%</span>
            {fun && <> · {fun.text}</>}
          </div>
        </>
      )}
    </div>
  );
}

/** "Judging…" state with a live stopwatch. */
function JudgingScreen() {
  const startRef = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    startRef.current = Date.now();
    const id = setInterval(() => setElapsed((Date.now() - startRef.current) / 1000), 100);
    return () => clearInterval(id);
  }, []);
  const line = WAIT_LINES[Math.min(WAIT_LINES.length - 1, Math.floor(elapsed / 1.6))];
  return (
    <div className="py-8 flex flex-col items-center text-center gap-2">
      <span className="w-5 h-5 rounded-full border-2 border-[#E4E7EC] border-t-[#0866FF] animate-spin" />
      <div className="text-[14.5px] text-[#5D6375] min-h-[20px]">{line}</div>
      <div className="text-[13px] text-[#9AA0AE] tabular-nums">{elapsed.toFixed(1)} s</div>
    </div>
  );
}

function CaseChip({ active, passed, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-[14px] cursor-pointer transition-colors duration-150 ${
        active ? 'bg-[#F2F4F7] text-[#1E2130] font-medium' : 'text-[#8F939C] hover:text-[#3F4452] hover:bg-[#F6F7F9]'
      }`}
    >
      {passed !== undefined && <span className={`w-1.5 h-1.5 rounded-full ${passed ? 'bg-[#22B39B]' : 'bg-[#EC4B67]'}`} />}
      {children}
    </button>
  );
}

function Field({ label, children, tone }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[13px] text-[#9AA0AE]">{label}</div>
      <pre
        className={`px-3 py-2 rounded-md border font-mono text-[14px] leading-[1.6] overflow-auto max-h-28 custom-scrollbar whitespace-pre ${
          tone === 'bad'
            ? 'bg-[#FDF6F7] border-[#F8DCE1] text-[#3F4452]'
            : tone === 'good'
              ? 'bg-[#F2FBF8] border-[#D3F1E9] text-[#3F4452]'
              : 'bg-[#F3F7FC] border-[#E1E9F4] text-[#3F4452]'
        }`}
      >
        {children}
      </pre>
    </div>
  );
}

const VERDICT_TITLE = {
  ACCEPTED: 'Accepted',
  WRONG_ANSWER: 'Wrong Answer',
  TIME_LIMIT_EXCEEDED: 'Time Limit Exceeded',
  MEMORY_LIMIT_EXCEEDED: 'Memory Limit Exceeded',
  RUNTIME_ERROR: 'Runtime Error',
  COMPILE_ERROR: 'Compile Error',
  INTERNAL_ERROR: 'Judge Error',
};

/** Verdicts where the code did not produce comparable output: show only the error. */
const ERROR_VERDICTS = new Set(['COMPILE_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'INTERNAL_ERROR']);

export function verdictTitle(verdict) {
  return VERDICT_TITLE[verdict] || (verdict ? verdict.replace(/_/g, ' ').toLowerCase() : 'Pending');
}

export function isErrorVerdict(verdict) {
  return ERROR_VERDICTS.has(verdict);
}

function isFinished(result) {
  return Boolean(result) && (result.status === 'DONE' || Boolean(result.verdict));
}

function errorFallback(result) {
  switch (result?.verdict) {
    case 'TIME_LIMIT_EXCEEDED':
      return 'Your code took longer than the time limit.';
    case 'MEMORY_LIMIT_EXCEEDED':
      return 'Your code used more memory than the limit.';
    case 'INTERNAL_ERROR':
      return 'The judge hit a problem. Please try again.';
    default:
      return 'No error message was produced.';
  }
}

/** Red error block: title + message (+ the input it failed on, when known). */
function ErrorBlock({ result, failedInput }) {
  return (
    <div className="space-y-3">
      <div className="text-[20px] font-semibold text-[#EC4B67]">{verdictTitle(result.verdict)}</div>
      <pre className="px-4 py-3 rounded-lg bg-[#FDF6F7] border border-[#F8DCE1] font-mono text-[13.5px] leading-[1.65] text-[#B4344C] whitespace-pre-wrap break-words overflow-auto max-h-64 custom-scrollbar">
        {result.compilerOutput || errorFallback(result)}
      </pre>
      {failedInput != null && <Field label="Last executed input">{failedInput}</Field>}
    </div>
  );
}

/**
 * Result of a full submission, shown in the temporary Pending / verdict tab of the question panel.
 * Errors show only the error message; otherwise verdict, "N / N test cases passed", runtime and memory.
 */
export function ResultPanel({ submissionResult = null, executing = false, className = '' }) {
  const verdict = submissionResult?.verdict;
  const isAccepted = verdict === 'ACCEPTED';
  const total = submissionResult?.totalCount || 0;
  const passed = submissionResult?.passedCount ?? 0;
  const speedFun = speedLabel(submissionResult?.runtimePercentile);
  const memoryFun = memoryLabel(submissionResult?.memoryPercentile);

  if (executing || (submissionResult && !isFinished(submissionResult))) {
    return (
      <div className={className}>
        <JudgingScreen />
      </div>
    );
  }
  if (!submissionResult) return null;

  const submittedAt = submissionResult.createdAt
    ? new Date(submissionResult.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null;

  if (isErrorVerdict(verdict)) {
    return (
      <div className={`space-y-3 ${className}`}>
        <ErrorBlock result={submissionResult} />
        <p className="text-[13px] text-[#9AA0AE]">
          {total > 0 && `${passed} / ${total} test cases passed`}
          {submittedAt && `${total > 0 ? ' · ' : ''}Submitted ${submittedAt}`}
        </p>
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3 flex-wrap">
          <span className={`text-[20px] font-semibold ${isAccepted ? 'text-[#22B39B]' : 'text-[#EC4B67]'}`}>{verdictTitle(verdict)}</span>
          {total > 0 && (
            <span className="text-[14px] text-[#9AA0AE]">
              {passed} / {total} test cases passed
            </span>
          )}
        </div>
        {submissionResult.score > 0 && (
          <span className="h-7 px-2.5 inline-flex items-center rounded-md bg-[#E6F8F4] text-[#22B39B] text-[14px] font-semibold">
            +{submissionResult.score} pts
          </span>
        )}
      </div>

      {isAccepted && total > 0 && (
        <div className="flex items-center gap-2.5 rounded-lg bg-[#F2FBF8] border border-[#D3F1E9] px-4 py-3 text-[14.5px] text-[#1E7F6E]">
          <span className="w-6 h-6 rounded-full bg-[#22B39B] text-white inline-flex items-center justify-center shrink-0">
            <Icon name="check" size={14} strokeWidth={2.6} />
          </span>
          All {total} test cases passed
        </div>
      )}
      {!isAccepted && submissionResult.failedCaseIndex && (
        <div className="rounded-lg bg-[#FDF6F7] border border-[#F8DCE1] px-4 py-3 text-[14.5px] text-[#B4344C]">
          Wrong output on test case #{submissionResult.failedCaseIndex}
          {total > 0 && ` of ${total}`}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <StatTile label="Runtime" value={formatRuntime(submissionResult.runtimeMs)} percentile={submissionResult.runtimePercentile} fun={speedFun} />
        <StatTile label="Memory" value={formatMemory(submissionResult.memoryKb)} percentile={submissionResult.memoryPercentile} fun={memoryFun} />
      </div>

      {submittedAt && <p className="text-[13px] text-[#9AA0AE]">Submitted {submittedAt}</p>}
    </div>
  );
}

/** Label for the temporary submission tab: Pending → Accepted / Wrong Answer / Compile Error… */
export function SubmissionTabLabel({ submissionResult, executing }) {
  const pending = executing || (submissionResult && !isFinished(submissionResult));
  const verdict = submissionResult?.verdict;
  const color = pending ? 'text-[#0866FF]' : verdict === 'ACCEPTED' ? 'text-[#22B39B]' : 'text-[#EC4B67]';
  return (
    <span className={`inline-flex items-center gap-1.5 ${color}`}>
      {pending ? (
        <span className="w-3 h-3 rounded-full border-2 border-[#D5DEF5] border-t-[#0866FF] animate-spin" />
      ) : (
        <span className={`w-1.5 h-1.5 rounded-full ${verdict === 'ACCEPTED' ? 'bg-[#22B39B]' : 'bg-[#EC4B67]'}`} />
      )}
      {pending ? 'Pending' : verdictTitle(verdict)}
    </span>
  );
}

/**
 * Bottom console: one "Test case" tab.
 * Before a run: sample inputs + expected output.
 * After a run: verdict, pass/fail per case, Input / Output / Expected.
 * On an error (compile, runtime, time limit…): only the error message.
 */
export default function TestCaseConsole({
  sampleCases = [],
  submissionResult = null, // latest RUN result
  executing = false, // a RUN is in progress
  onRun,
  onSubmit,
  disabled = false,
  height,
  showActions = true,
  onClose,
}) {
  const [selectedCaseIndex, setSelectedCaseIndex] = useState(0);

  const runDone = isFinished(submissionResult);
  const verdict = submissionResult?.verdict;
  const runError = runDone && isErrorVerdict(verdict);
  const sampleResults = runDone ? submissionResult?.sampleResults || [] : [];
  const passedCount = sampleResults.filter((s) => s.passed).length;
  const allPassed = sampleResults.length > 0 && passedCount === sampleResults.length;
  const caseIndex = Math.min(selectedCaseIndex, Math.max(0, sampleCases.length - 1));
  const failedIdx = submissionResult?.failedCaseIndex ? submissionResult.failedCaseIndex - 1 : null;
  const failedInput = failedIdx != null ? sampleCases[failedIdx]?.input ?? null : null;
  const caseResult = sampleResults[caseIndex];

  return (
    <div
      style={height ? { height: `${height}px` } : undefined}
      className={`bg-white flex flex-col shrink-0 overflow-hidden select-text ${height ? '' : 'h-64'}`}
    >
      {/* Header */}
      <div className="ws-card-head justify-between">
        <span className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded-md bg-[#F2F6FF] text-[#2F6BED] text-[14px] font-medium">
          <Icon name="check" size={15} strokeWidth={1.8} />
          Test case
        </span>

        <div className="flex items-center gap-2">
          {showActions && (
            <>
              <button
                type="button"
                onClick={onRun}
                disabled={disabled || executing}
                className="h-8 px-4 rounded-md bg-[#F2F6FF] text-[#0866FF] text-[14.5px] disabled:opacity-50 cursor-pointer"
              >
                {executing ? 'Running…' : 'Run'}
              </button>
              <button
                type="button"
                onClick={onSubmit}
                disabled={disabled || executing}
                className="h-8 px-4 rounded-md bg-[#0866FF] text-white text-[14.5px] font-medium disabled:opacity-50 cursor-pointer"
              >
                Submit
              </button>
            </>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Hide test cases"
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-[#A3A7B1] hover:text-[#3F4452] hover:bg-[#F6F7F9] cursor-pointer"
            >
              <Icon name="close" size={15} strokeWidth={1.6} />
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 text-[14.5px] custom-scrollbar">
        {executing || (submissionResult && !runDone) ? (
          <JudgingScreen />
        ) : runError ? (
          <ErrorBlock result={submissionResult} failedInput={failedInput} />
        ) : sampleCases.length === 0 ? (
          <p className="py-6 text-center text-[14.5px] text-[#9AA0AE]">This problem has no sample test cases.</p>
        ) : (
          <div className="space-y-3">
            {runDone && sampleResults.length > 0 && (
              <div className="flex items-baseline gap-3">
                <span className={`text-[20px] font-semibold ${allPassed ? 'text-[#22B39B]' : 'text-[#EC4B67]'}`}>
                  {allPassed ? 'Accepted' : 'Wrong Answer'}
                </span>
                <span className="text-[14px] text-[#9AA0AE]">
                  {allPassed ? 'All sample cases passed' : `${passedCount} / ${sampleResults.length} sample cases passed`}
                  {submissionResult.runtimeMs != null && ` · Runtime ${formatRuntime(submissionResult.runtimeMs)}`}
                </span>
              </div>
            )}

            <div className="flex items-center gap-1 flex-wrap">
              {sampleCases.map((_, idx) => (
                <CaseChip
                  key={idx}
                  active={caseIndex === idx}
                  passed={sampleResults[idx] ? Boolean(sampleResults[idx].passed) : undefined}
                  onClick={() => setSelectedCaseIndex(idx)}
                >
                  Case {idx + 1}
                </CaseChip>
              ))}
            </div>

            {sampleCases[caseIndex] && (
              <div className="space-y-3">
                <Field label="Input">{sampleCases[caseIndex].input}</Field>
                {caseResult && (
                  <Field label="Output" tone={caseResult.passed ? 'good' : 'bad'}>
                    {caseResult.actualOutput || '(no output)'}
                  </Field>
                )}
                <Field label="Expected">{sampleCases[caseIndex].expectedOutput}</Field>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
