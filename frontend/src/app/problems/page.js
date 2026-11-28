'use client';

import { useEffect, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { problemsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Icon } from '@/components/ui/Icon';
import { DifficultyPill } from '@/components/EditorChrome';
import { PageShell, UnderlineTab } from '@/components/arena/PageShell';

const PAGE_SIZE = 15;

const DIFFICULTIES = [
  { value: '', label: 'All' },
  { value: 'EASY', label: 'Easy' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'HARD', label: 'Hard' },
];

function ProblemsList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { loading: authLoading } = useAuth();

  const [problems, setProblems] = useState([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [page, setPage] = useState(0);
  const [difficulty, setDifficulty] = useState(searchParams.get('difficulty') || '');
  const [tag, setTag] = useState(searchParams.get('tag') || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchProblems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await problemsApi.list({
        difficulty: difficulty || undefined,
        tag: tag || undefined,
        page,
        size: PAGE_SIZE,
      });
      setProblems(data.content || []);
      setTotalPages(data.totalPages || 0);
      setTotalElements(data.totalElements || 0);
    } catch (err) {
      if (err.status === 401) {
        router.push('/login?redirect=/problems');
        return;
      }
      setError(err.message || 'Failed to load problems');
    } finally {
      setLoading(false);
    }
  }, [difficulty, tag, page, router]);

  useEffect(() => {
    if (!authLoading) {
      fetchProblems();
    }
  }, [authLoading, fetchProblems]);

  return (
    <PageShell
      active="problems"
      title="Problems"
      subtitle={totalElements ? `${totalElements} problems to practice` : 'Practice at your own pace'}
      actions={
        <Link
          href="/dashboard"
          className="hidden sm:inline-flex h-9 px-3.5 items-center rounded-md text-[14px] font-medium text-[#2F6BED] hover:bg-[#F2F6FF]"
        >
          Back to dashboard
        </Link>
      }
    >
      <div className="max-w-[1120px] mx-auto px-6 py-7 space-y-5">
        {/* Filters */}
        <section className="rounded-xl border border-[#E6EAF0] bg-white">
          <div className="px-6 pt-5">
            <h2 className="text-[15px] font-semibold text-[#10131F]">Filters</h2>
          </div>
          <div className="px-6 mt-1 border-b border-[#EEF1F5] flex items-end">
            {DIFFICULTIES.map((d) => (
              <UnderlineTab
                key={d.label}
                active={difficulty === d.value}
                onClick={() => {
                  setDifficulty(d.value);
                  setPage(0);
                }}
              >
                {d.label}
              </UnderlineTab>
            ))}
          </div>
          <div className="px-6 py-4 flex items-center gap-2">
            <div className="flex-1 h-10 rounded-lg border border-[#0866FF]/40 focus-within:border-[#0866FF] bg-white flex items-center gap-2 px-3 transition-colors">
              <Icon name="search" size={16} strokeWidth={1.8} className="text-[#6B7280] shrink-0" />
              <input
                type="text"
                placeholder="Search by tag, e.g. array"
                value={tag}
                onChange={(e) => {
                  setTag(e.target.value);
                  setPage(0);
                }}
                aria-label="Filter by tag"
                className="flex-1 min-w-0 bg-transparent outline-none text-[14.5px] text-[#10131F] placeholder:text-[#A3A7B1]"
              />
              {tag && (
                <button type="button" onClick={() => setTag('')} aria-label="Clear search" className="text-[#A3A7B1] hover:text-[#3F4452] cursor-pointer">
                  <Icon name="close" size={14} strokeWidth={2} />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={fetchProblems}
              title="Refresh list"
              aria-label="Refresh list"
              className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-[#E4E7EC] text-[#5D6375] hover:text-[#10131F] hover:bg-[#F6F7F9] cursor-pointer"
            >
              <Icon name="reset" size={16} strokeWidth={1.8} />
            </button>
          </div>
        </section>

        {error && (
          <div className="rounded-lg border border-[#F8DCE1] bg-[#FDF6F7] px-4 py-3 text-[14px] text-[#B4344C]">{error}</div>
        )}

        {/* Problem table */}
        <section className="rounded-xl border border-[#E6EAF0] bg-white overflow-hidden">
          <div className="hidden md:grid grid-cols-[56px_minmax(0,1fr)_110px_minmax(0,220px)_80px_120px] gap-4 px-6 h-11 items-center border-b border-[#EEF1F5] font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">
            <span>#</span>
            <span>Title</span>
            <span>Difficulty</span>
            <span>Tags</span>
            <span className="text-right">Points</span>
            <span className="text-right">Limits</span>
          </div>

          {loading ? (
            <div className="divide-y divide-[#EEF1F5]">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-14 px-6 flex items-center gap-4 animate-pulse">
                  <span className="h-3 w-6 rounded bg-[#F2F4F7]" />
                  <span className="h-3 w-1/3 rounded bg-[#F2F4F7]" />
                </div>
              ))}
            </div>
          ) : problems.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="font-heading text-[16.5px] font-bold tracking-[-0.01em] text-[#10131F]">No problems match these filters</p>
              <p className="mt-1 text-[14px] text-[#6B7280]">Try another tag or difficulty.</p>
              {(difficulty || tag) && (
                <button
                  type="button"
                  onClick={() => {
                    setDifficulty('');
                    setTag('');
                    setPage(0);
                  }}
                  className="mt-4 h-9 px-4 rounded-md bg-[#F2F6FF] text-[#2F6BED] text-[14px] font-medium hover:bg-[#E6EEFF] cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-[#EEF1F5]">
              {problems.map((prob, idx) => {
                const tags = Array.isArray(prob.tags) ? prob.tags : Array.from(prob.tags || []);
                return (
                  <li key={prob.id}>
                    <Link
                      href={`/problems/${prob.slug}`}
                      className="group grid grid-cols-[40px_minmax(0,1fr)_auto] md:grid-cols-[56px_minmax(0,1fr)_110px_minmax(0,220px)_80px_120px] gap-4 px-6 py-3.5 items-center hover:bg-[#FAFBFC] focus-visible:outline-none focus-visible:bg-[#F2F6FF]"
                    >
                      <span className="text-[14px] text-[#9AA0AE] tabular-nums">{page * PAGE_SIZE + idx + 1}</span>
                      <span className="min-w-0 text-[15px] font-medium text-[#10131F] group-hover:text-[#0866FF] truncate">{prob.title}</span>
                      <span>
                        <DifficultyPill value={prob.difficulty} />
                      </span>
                      <span className="hidden md:flex min-w-0 flex-wrap gap-1">
                        {tags.slice(0, 3).map((t) => (
                          <span key={t} className="h-[22px] px-2 inline-flex items-center rounded bg-[#EEF1F5] text-[11.5px] font-medium uppercase tracking-[0.03em] text-[#5C6A78]">
                            {t}
                          </span>
                        ))}
                        {tags.length > 3 && <span className="text-[12px] text-[#2F6BED] font-medium self-center">+{tags.length - 3}</span>}
                      </span>
                      <span className="hidden md:block text-right text-[14px] text-[#3F4452] tabular-nums">{prob.points}</span>
                      <span className="hidden md:block text-right text-[13px] text-[#9AA0AE] tabular-nums">
                        {((prob.timeLimitMs || 2000) / 1000).toFixed(1)}s · {prob.memoryLimitMb || 256}MB
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-3 text-[13.5px] text-[#6B7280]">
            <span>
              Page {page + 1} of {totalPages} · {totalElements} problems
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className="h-9 px-3 rounded-md border border-[#E4E7EC] bg-white hover:bg-[#F6F7F9] disabled:opacity-40 cursor-pointer"
              >
                ← Prev
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className="h-9 px-3 rounded-md border border-[#E4E7EC] bg-white hover:bg-[#F6F7F9] disabled:opacity-40 cursor-pointer"
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

export default function ProblemsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-[14px] text-[#9AA0AE]">Loading problems…</div>}>
      <ProblemsList />
    </Suspense>
  );
}
