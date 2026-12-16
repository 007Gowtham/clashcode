'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { aiApi } from '@/lib/api';

/**
 * End-of-contest recap: numbers computed by ClashCode, words written by the Tenora AI service.
 * The recap is stored server-side, so revisiting a room shows it again without a new AI call.
 */

const label = 'font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]';
const card = 'rounded-xl border border-[#E6EAF0] bg-white';

const VERDICT_STYLE = {
  AC: 'bg-[#EAF8F0] text-[#1E8E5A]',
  WA: 'bg-[#FDF0F2] text-[#B4344C]',
  TLE: 'bg-[#FFF6E0] text-[#A86F00]',
  MLE: 'bg-[#F3EEFF] text-[#6B46C1]',
  RE: 'bg-[#FFF0EA] text-[#C2571F]',
  CE: 'bg-[#F2F4F7] text-[#5D6375]',
};

const DIFF_STYLE = {
  EASY: 'text-[#1E8E5A] bg-[#EAF8F0]',
  MEDIUM: 'text-[#A86F00] bg-[#FFF6E0]',
  HARD: 'text-[#B4344C] bg-[#FDF0F2]',
};

export function AiRecap({ roomId, currentUserId }) {
  const [recap, setRecap] = useState(null);
  const [error, setError] = useState('');
  const [retrying, setRetrying] = useState(false);
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await aiApi.getRecap(roomId);
      setRecap(data);
      setError('');
      if (data.status === 'PENDING' || data.status === 'NOT_READY') {
        timer.current = setTimeout(load, 4000);
      }
    } catch (err) {
      setError(err.message || 'Could not load the recap');
    }
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return undefined;
    load();
    return () => clearTimeout(timer.current);
  }, [roomId, load]);

  const retry = async () => {
    setRetrying(true);
    try {
      setRecap(await aiApi.retryRecap(roomId));
      clearTimeout(timer.current);
      timer.current = setTimeout(load, 4000);
    } catch (err) {
      setError(err.message || 'Retry failed');
    } finally {
      setRetrying(false);
    }
  };

  if (error && !recap) {
    return <div className={`${card} px-5 py-4 text-[13.5px] text-[#6B7280]`}>AI recap unavailable: {error}</div>;
  }
  if (!recap || recap.status === 'NOT_READY') {
    return <div className={`${card} px-5 py-4 text-[13.5px] text-[#6B7280] animate-pulse`}>Crunching the contest stats…</div>;
  }

  const { status, stats, summary } = recap;
  const notesByTitle = Object.fromEntries((summary?.problem_notes || []).map((n) => [n.problem_title, n.note]));
  const problems = stats?.problems || [];
  const coders = stats?.topCoders || [];
  const squads = stats?.topSquads || [];

  return (
    <section className="space-y-4">
      {/* AI headline + overview */}
      <div className="rounded-xl bg-gradient-to-br from-[#F3F7FF] to-[#F7F3FF] border border-[#E3E9FB] px-6 py-5">
        <div className="flex items-center justify-between gap-3">
          <span className={`${label} text-[#6B5BD6]`}>✦ AI recap</span>
          {status === 'FAILED' && (
            <button
              onClick={retry}
              disabled={retrying}
              className="h-8 px-3 rounded-md bg-white border border-[#E3E9FB] text-[13px] font-medium text-[#2F6BED] hover:bg-[#F2F6FF] disabled:opacity-50"
            >
              {retrying ? 'Retrying…' : 'Retry'}
            </button>
          )}
        </div>
        {status === 'DONE' && summary ? (
          <>
            <h3 className="mt-2 text-[20px] font-bold tracking-[-0.02em] text-[#10131F]">{summary.headline}</h3>
            <p className="mt-2 text-[14.5px] leading-relaxed text-[#3F4452]">{summary.overview}</p>
            {summary.highlights?.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {summary.highlights.map((h, i) => (
                  <li key={i} className="flex gap-2 text-[14px] text-[#3F4452]">
                    <span className="text-[#6B5BD6]">•</span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : status === 'PENDING' ? (
          <div className="mt-3 space-y-2 animate-pulse">
            <div className="h-5 w-2/3 rounded bg-[#E3E9FB]" />
            <div className="h-3.5 w-full rounded bg-[#ECEFFA]" />
            <div className="h-3.5 w-5/6 rounded bg-[#ECEFFA]" />
            <p className="text-[13px] text-[#8A909E]">The AI is writing the recap…</p>
          </div>
        ) : (
          <p className="mt-2 text-[13.5px] text-[#6B7280]">
            {status === 'SKIPPED' ? 'No submissions this time, so there is nothing to recap.' : `The AI write-up is unavailable (${recap.error || 'unknown error'}). The stats below are still accurate.`}
          </p>
        )}
      </div>

      {/* Top coders / squads */}
      {(coders.length > 0 || squads.length > 0) && (
        <div className={`grid gap-4 ${squads.length > 0 ? 'sm:grid-cols-2' : ''}`}>
          {coders.length > 0 && (
            <div className={`${card} px-5 py-4`}>
              <div className={label}>Top coders</div>
              <ol className="mt-3 space-y-2">
                {coders.map((c) => (
                  <li key={c.userId} className="flex items-center gap-3 text-[14px]">
                    <span className="w-5 text-[#9AA0AE] tabular-nums">{c.rank}</span>
                    <span className="flex-1 truncate font-medium text-[#10131F]">
                      {c.username}
                      {c.userId === currentUserId && <span className="ml-1.5 text-[12px] text-[#2F6BED]">You</span>}
                    </span>
                    <span className="text-[12.5px] text-[#9AA0AE]">{c.solved} solved · {c.attempts} tries</span>
                    <span className="w-12 text-right font-semibold tabular-nums">{c.score}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {squads.length > 0 && (
            <div className={`${card} px-5 py-4`}>
              <div className={label}>Top squads</div>
              <ol className="mt-3 space-y-2">
                {squads.map((s) => (
                  <li key={s.teamName + s.rank} className="flex items-center gap-3 text-[14px]">
                    <span className="w-5 text-[#9AA0AE] tabular-nums">{s.rank}</span>
                    <div className="flex-1 min-w-0">
                      <div className="truncate font-medium text-[#10131F]">{s.teamName}</div>
                      {s.members?.length > 0 && <div className="truncate text-[12px] text-[#9AA0AE]">{s.members.join(', ')}</div>}
                    </div>
                    <span className="text-[12.5px] text-[#9AA0AE]">{s.solved} solved</span>
                    <span className="w-12 text-right font-semibold tabular-nums">{s.score}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {/* Per-problem breakdown */}
      {problems.length > 0 && (
        <div className={`${card} overflow-hidden`}>
          <div className={`${label} px-5 pt-4`}>Problem breakdown</div>
          <ul className="mt-2 divide-y divide-[#EEF1F5]">
            {problems.map((p) => (
              <li key={p.problemId} className="px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-medium text-[#10131F]">{p.title}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${DIFF_STYLE[p.difficulty] || ''}`}>{p.difficulty}</span>
                  {p.hardest && <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#10131F] text-white">Hardest</span>}
                  <span className="ml-auto text-[12.5px] text-[#9AA0AE]">
                    {p.solved}/{p.attempted} solved
                    {p.firstSolveMinutes != null && ` · first AC at ${p.firstSolveMinutes} min`}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className="flex-1 h-2 rounded-full bg-[#EEF1F5] overflow-hidden">
                    <div className="h-full rounded-full bg-[#0866FF]" style={{ width: `${Math.min(100, p.solveRate || 0)}%` }} />
                  </div>
                  <span className="w-12 text-right text-[13px] font-medium tabular-nums text-[#3F4452]">{p.solveRate}%</span>
                </div>
                {Object.keys(p.verdicts || {}).length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(p.verdicts)
                      .sort((a, b) => b[1] - a[1])
                      .map(([v, n]) => (
                        <span key={v} className={`px-1.5 py-0.5 rounded text-[11.5px] font-semibold tabular-nums ${VERDICT_STYLE[v] || 'bg-[#F2F4F7] text-[#5D6375]'}`}>
                          {v} {n}
                        </span>
                      ))}
                  </div>
                )}
                {notesByTitle[p.title] && <p className="mt-2 text-[13px] leading-snug text-[#6B7280]">{notesByTitle[p.title]}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Advice */}
      {status === 'DONE' && summary?.advice_for_next_time?.length > 0 && (
        <div className={`${card} px-5 py-4`}>
          <div className={label}>For next time</div>
          <ul className="mt-2 space-y-1.5">
            {summary.advice_for_next_time.map((a, i) => (
              <li key={i} className="flex gap-2 text-[14px] text-[#3F4452]">
                <span className="text-[#1E8E5A]">→</span>
                <span>{a}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
