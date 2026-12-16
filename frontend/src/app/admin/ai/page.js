'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { aiApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { PageShell } from '@/components/arena/PageShell';

/**
 * Admin-only AI question lab. Tenora generates a draft; the admin reviews and edits it here.
 * Only "Approve & publish" inserts it into the problems table. Nothing is published automatically.
 */

const label = 'font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]';
const input = 'w-full rounded-md border border-[#E6EAF0] bg-white px-3 py-2 text-[13.5px] text-[#10131F] focus:outline-none focus:border-[#0866FF]';
const mono = `${input} font-mono text-[12.5px]`;
const btn = 'h-9 px-4 inline-flex items-center rounded-md text-[13.5px] font-medium disabled:opacity-50 disabled:cursor-not-allowed';

const STATUS_STYLE = {
  GENERATING: 'bg-[#F2F6FF] text-[#2F6BED]',
  READY: 'bg-[#FFF6E0] text-[#A86F00]',
  FAILED: 'bg-[#FDF0F2] text-[#B4344C]',
  APPROVED: 'bg-[#EAF8F0] text-[#1E8E5A]',
};

export default function AdminAiPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const isAdmin = user?.role === 'ROLE_ADMIN';

  const [drafts, setDrafts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState({ topic: '', difficulty: 'medium', tags: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [checks, setChecks] = useState({}); // draft id -> last judge re-run
  const poll = useRef(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) router.push('/login?redirect=/admin/ai');
    else if (!isAdmin) router.push('/problems');
  }, [user, authLoading, isAdmin, router]);

  const refresh = useCallback(async () => {
    try {
      const list = await aiApi.listDrafts();
      setDrafts(list);
      clearTimeout(poll.current);
      if (list.some((d) => d.status === 'GENERATING')) poll.current = setTimeout(refresh, 4000);
    } catch (err) {
      setError(err.message || 'Failed to load drafts');
    }
  }, []);

  useEffect(() => {
    if (isAdmin) refresh();
    return () => clearTimeout(poll.current);
  }, [isAdmin, refresh]);

  const generate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const draft = await aiApi.generate({
        topic: form.topic,
        difficulty: form.difficulty,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        notes: form.notes,
      });
      setSelectedId(draft.id);
      setNotice('Generating… this usually takes 20–90 seconds (the reference solution is run through the judge).');
      await refresh();
    } catch (err) {
      setError(err.message || 'Generation failed to start');
    } finally {
      setBusy(false);
    }
  };

  const selected = drafts.find((d) => d.id === selectedId) || null;

  if (authLoading || !isAdmin) return null;

  return (
    <PageShell active="admin" title="Admin" subtitle="AI question lab">
      <div className="max-w-6xl mx-auto px-6 py-7 w-full space-y-6">
        <div className="flex items-start justify-between gap-4 pb-6 border-b border-[#EEF1F5]">
          <div>
            <h1 className="text-[22px] tracking-[-0.01em] font-semibold text-[#10131F]">AI question lab</h1>
            <p className="text-[13.5px] text-[#6B7280] mt-1">
              Generate a draft, review and edit it, then approve. Drafts are never visible to players until you approve them.
            </p>
          </div>
          <Link href="/admin/problems" className={`${btn} bg-[#F2F6FF] text-[#2F6BED] hover:bg-[#E6EEFF]`}>Problem management</Link>
        </div>

        {error && <div className="p-3 rounded-md text-[13.5px] bg-[#FDF6F7] text-[#B4344C] border border-[#F8DCE1]">{error}</div>}
        {notice && <div className="p-3 rounded-md text-[13.5px] bg-[#F3F7FF] text-[#2F6BED] border border-[#E3E9FB]">{notice}</div>}

        <form onSubmit={generate} className="rounded-xl border border-[#E6EAF0] bg-white p-5 grid gap-4 md:grid-cols-[2fr_1fr_2fr]">
          <div>
            <div className={label}>Topic</div>
            <input className={`${input} mt-1.5`} required minLength={3} maxLength={200} placeholder="e.g. graphs - shortest path"
              value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
          </div>
          <div>
            <div className={label}>Difficulty</div>
            <select className={`${input} mt-1.5`} value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <div>
            <div className={label}>Tags (comma separated)</div>
            <input className={`${input} mt-1.5`} placeholder="graphs, bfs" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
          </div>
          <div className="md:col-span-3">
            <div className={label}>Notes for the AI (optional)</div>
            <textarea className={`${input} mt-1.5`} rows={2} maxLength={2000} placeholder="e.g. single test case per input, n up to 10^5"
              value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="md:col-span-3 flex justify-end">
            <button type="submit" disabled={busy} className={`${btn} bg-[#0866FF] text-white hover:bg-[#0657D9]`}>
              {busy ? 'Starting…' : '✦ Generate question'}
            </button>
          </div>
        </form>

        <div className="grid gap-6 md:grid-cols-[280px_1fr]">
          <aside className="space-y-2">
            <div className={label}>Drafts</div>
            {drafts.length === 0 && <p className="text-[13px] text-[#9AA0AE]">No drafts yet.</p>}
            {drafts.map((d) => (
              <button key={d.id} onClick={() => { setSelectedId(d.id); setNotice(''); setError(''); }}
                className={`w-full text-left rounded-lg border px-3 py-2.5 ${d.id === selectedId ? 'border-[#0866FF] bg-[#F7FAFF]' : 'border-[#E6EAF0] bg-white hover:bg-[#FAFBFD]'}`}>
                <div className="flex items-center gap-2">
                  <span className={`px-1.5 py-0.5 rounded text-[10.5px] font-semibold ${STATUS_STYLE[d.status] || ''}`}>{d.status}</span>
                  <span className="text-[11.5px] text-[#9AA0AE]">{d.difficulty}</span>
                  {d.validated && <span className="text-[11.5px] text-[#1E8E5A]">✓ validated</span>}
                </div>
                <div className="mt-1 text-[13.5px] font-medium text-[#10131F] truncate">{d.question?.title || d.topic}</div>
              </button>
            ))}
          </aside>

          <main>
            {selected ? (
              <DraftEditor key={selected.id + selected.status + (selected.updatedAt || '')} draft={selected}
                onChanged={refresh} setError={setError} setNotice={setNotice}
                check={checks[selected.id]} setCheck={(c) => setChecks((all) => ({ ...all, [selected.id]: c }))} />
            ) : (
              <div className="rounded-xl border border-dashed border-[#E6EAF0] px-6 py-12 text-center text-[14px] text-[#9AA0AE]">
                Generate a question or pick a draft to review it.
              </div>
            )}
          </main>
        </div>
      </div>
    </PageShell>
  );
}

function DraftEditor({ draft, onChanged, setError, setNotice, check, setCheck }) {
  const [q, setQ] = useState(() => (draft.question ? structuredClone(draft.question) : null));
  const [limits, setLimits] = useState({ points: '', timeLimitMs: 2000, memoryLimitMb: 256 });
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showAttempts, setShowAttempts] = useState(false);
  const editable = draft.status === 'READY';

  const set = (field, value) => { setQ({ ...q, [field]: value }); setDirty(true); };
  const setTest = (list, i, field, value) => {
    const next = q[list].map((t, j) => (j === i ? { ...t, [field]: value } : t));
    set(list, next);
  };
  const addTest = (list) => set(list, [...(q[list] || []), { input: '', expected_output: '' }]);
  const removeTest = (list, i) => set(list, q[list].filter((_, j) => j !== i));

  const run = async (fn, okMessage) => {
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      if (okMessage) setNotice(typeof okMessage === 'function' ? okMessage(res) : okMessage);
      setDirty(false);
      await onChanged();
    } catch (err) {
      setError(err.message || 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(() => aiApi.updateDraft(draft.id, q), 'Edits saved.');
  const approve = () => {
    const warn = draft.validated && !dirty ? '' : '\n\nWarning: this draft is NOT validated by the judge; players may get wrong verdicts.';
    if (!confirm(`Publish this question to the problem pool?${warn}`)) return;
    run(async () => {
      if (dirty) await aiApi.updateDraft(draft.id, q);
      const body = { timeLimitMs: Number(limits.timeLimitMs), memoryLimitMb: Number(limits.memoryLimitMb) };
      if (limits.points) body.points = Number(limits.points);
      return aiApi.approveDraft(draft.id, body);
    }, (res) => `Published “${res.problem?.title}”. It is now in the problem list.${res.indexWarning ? ' ' + res.indexWarning : ''}`);
  };
  const revalidate = () => run(async () => {
    if (dirty) await aiApi.updateDraft(draft.id, q);
    const res = await aiApi.revalidateDraft(draft.id);
    setCheck(res);
    return res;
  }, (res) => (res.passed ? 'The reference solution passes every test. Draft marked validated.' : `Judge re-run: ${res.message}`));

  // Index counts sample tests first, then hidden ones (same order the judge ran them).
  const locate = (index) => {
    const n = check?.sampleCount ?? (q.sample_tests || []).length;
    return index < n ? ['sample_tests', index] : ['hidden_tests', index - n];
  };
  const canUseActual = (f) => f.verdict === 'WRONG_ANSWER' && !String(f.actual).endsWith('…');
  const useReference = (failures) => {
    const next = { ...q, sample_tests: [...q.sample_tests], hidden_tests: [...q.hidden_tests] };
    failures.filter(canUseActual).forEach((f) => {
      const [list, i] = locate(f.index);
      if (next[list][i]) next[list][i] = { ...next[list][i], expected_output: String(f.actual).replace(/\s+$/, '') };
    });
    setQ(next);
    setDirty(true);
    setCheck(null);
    setNotice('Expected outputs replaced with the reference solution\'s output. Review them, then Save and re-validate.');
  };

  const discard = () => {
    if (!confirm('Discard this draft?')) return;
    run(() => aiApi.discardDraft(draft.id), 'Draft discarded.');
  };

  if (draft.status === 'GENERATING') {
    return (
      <div className="rounded-xl border border-[#E6EAF0] bg-white px-6 py-10 text-center animate-pulse">
        <p className="text-[15px] font-medium text-[#10131F]">Generating “{draft.topic}”…</p>
        <p className="mt-1 text-[13px] text-[#9AA0AE]">Drafting, de-duplicating and running the reference solution through the judge.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Status / validation */}
      <div className={`rounded-xl px-5 py-4 border ${draft.validated ? 'bg-[#F3FBF6] border-[#CFEBDC]' : 'bg-[#FFFBF0] border-[#F3E3B5]'}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${STATUS_STYLE[draft.status] || ''}`}>{draft.status}</span>
          <span className="text-[14px] font-medium text-[#10131F]">
            {draft.validated ? '✓ Reference solution passed every test in the judge' : '⚠ Not validated: check the expected outputs by hand'}
          </span>
        </div>
        {q?.outputs_source === 'executed' ? (
          <p className="mt-1 text-[13px] text-[#3F4452]">
            Expected outputs were computed by running the reference solution in the judge (not written by the AI).{' '}
            {q.crosscheck?.passed
              ? `Cross-checked: the brute-force solution agreed on all ${q.crosscheck.total} inputs.`
              : 'Not cross-checked: the brute-force solution disagreed or failed (see the attempt log).'}
          </p>
        ) : q && (
          <p className="mt-1 text-[13px] text-[#B4344C]">No expected outputs yet: use Re-validate in judge, then use the reference output.</p>
        )}
        {draft.validationMessage && <p className="mt-1 text-[13px] text-[#6B7280]">{draft.validationMessage}</p>}
        {draft.error && <p className="mt-1 text-[13px] text-[#B4344C]">{draft.error}</p>}
        {draft.nearestExisting?.title && (
          <p className="mt-1 text-[12.5px] text-[#9AA0AE]">
            Closest existing problem: {draft.nearestExisting.title} (similarity {draft.nearestExisting.similarity})
          </p>
        )}
        {draft.status === 'APPROVED' && (
          <p className="mt-2 text-[13.5px]"><Link href="/problems" className="text-[#2F6BED] font-medium">View in the problem list →</Link></p>
        )}
      </div>

      {!q ? (
        <p className="text-[13.5px] text-[#6B7280]">The AI produced no usable draft. Try again with a different topic or notes.</p>
      ) : (
        <div className="rounded-xl border border-[#E6EAF0] bg-white p-5 space-y-4">
          <Field label="Title"><input className={input} disabled={!editable} value={q.title || ''} onChange={(e) => set('title', e.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Difficulty">
              <select className={input} disabled={!editable} value={q.difficulty} onChange={(e) => set('difficulty', e.target.value)}>
                <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
              </select>
            </Field>
            <Field label="Tags">
              <input className={input} disabled={!editable} value={(q.tags || []).join(', ')}
                onChange={(e) => set('tags', e.target.value.split(',').map((t) => t.trim()).filter(Boolean))} />
            </Field>
          </div>
          <Field label="Statement"><textarea className={input} rows={7} disabled={!editable} value={q.statement || ''} onChange={(e) => set('statement', e.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Input format"><textarea className={input} rows={4} disabled={!editable} value={q.input_format || ''} onChange={(e) => set('input_format', e.target.value)} /></Field>
            <Field label="Output format"><textarea className={input} rows={4} disabled={!editable} value={q.output_format || ''} onChange={(e) => set('output_format', e.target.value)} /></Field>
          </div>
          <Field label="Constraints"><textarea className={input} rows={3} disabled={!editable} value={q.constraints || ''} onChange={(e) => set('constraints', e.target.value)} /></Field>

          {['sample_tests', 'hidden_tests'].map((list) => (
            <div key={list}>
              <div className="flex items-center justify-between">
                <div className={label}>{list === 'sample_tests' ? 'Sample tests (shown to players)' : 'Hidden tests'} · {(q[list] || []).length}</div>
                {editable && <button type="button" onClick={() => addTest(list)} className="text-[12.5px] font-medium text-[#2F6BED]">+ Add</button>}
              </div>
              <div className="mt-2 space-y-2">
                {(q[list] || []).map((t, i) => (
                  <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-start">
                    <textarea className={mono} rows={2} disabled={!editable} placeholder="input" value={t.input} onChange={(e) => setTest(list, i, 'input', e.target.value)} />
                    <textarea className={mono} rows={2} disabled={!editable} placeholder="expected output" value={t.expected_output} onChange={(e) => setTest(list, i, 'expected_output', e.target.value)} />
                    {editable && <button type="button" onClick={() => removeTest(list, i)} className="h-8 px-2 text-[12.5px] text-[#B4344C]">Remove</button>}
                  </div>
                ))}
              </div>
            </div>
          ))}

          <Field label={`Reference solution (${q.reference_solution_language}) · admin only, never published`}>
            <pre className="max-h-72 overflow-auto rounded-md bg-[#0B0D14] text-[#E6EAF0] p-3 text-[12px] leading-relaxed">{q.reference_solution}</pre>
          </Field>
          {q.brute_force_solution && (
            <Field label={`Brute-force solution (${q.reference_solution_language}) · used only to cross-check, admin only, never published`}>
              <pre className="max-h-72 overflow-auto rounded-md bg-[#1A1D29] text-[#E6EAF0] p-3 text-[12px] leading-relaxed">{q.brute_force_solution}</pre>
            </Field>
          )}
          <Field label="Editorial (stored in the AI index, not shown to players)">
            <textarea className={input} rows={4} disabled={!editable} value={q.editorial || ''} onChange={(e) => set('editorial', e.target.value)} />
          </Field>
        </div>
      )}

      {/* Last judge re-run */}
      {editable && q && check && !check.passed && check.failedTests?.length > 0 && (
        <div className="rounded-xl border border-[#F8DCE1] bg-[#FDF6F7] px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <span className={label}>Failing tests in the judge · {check.failedTests.length}</span>
            {check.failedTests.some(canUseActual) && (
              <button onClick={() => useReference(check.failedTests)} className="text-[12.5px] font-medium text-[#2F6BED]">
                Use reference output for all wrong answers
              </button>
            )}
          </div>
          <p className="mt-1 text-[12.5px] text-[#6B7280]">
            Decide who is right: the expected output or the reference solution. Only replace an expected output if you have checked it by hand.
          </p>
          <ul className="mt-2 space-y-2">
            {check.failedTests.map((f) => {
              const [list, i] = locate(f.index);
              return (
                <li key={f.index} className="rounded-md bg-white border border-[#F3E3E6] px-3 py-2 text-[12.5px]">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{list === 'sample_tests' ? 'Sample' : 'Hidden'} #{i + 1}</span>
                    <span className="text-[#B4344C]">{f.verdict}</span>
                    {canUseActual(f) && (
                      <button onClick={() => useReference([f])} className="ml-auto text-[#2F6BED] font-medium">Use reference output</button>
                    )}
                  </div>
                  <div className="mt-1 grid gap-2 sm:grid-cols-2 font-mono">
                    <div><span className="text-[#9AA0AE]">expected </span>{f.expected}</div>
                    <div><span className="text-[#9AA0AE]">reference gave </span>{f.actual}</div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Attempt log */}
      {draft.attempts?.length > 0 && (
        <div className="rounded-xl border border-[#E6EAF0] bg-white">
          <button onClick={() => setShowAttempts(!showAttempts)} className="w-full flex items-center justify-between px-5 py-3">
            <span className={label}>Attempt log · {draft.attempts.length}</span>
            <span className="text-[12.5px] text-[#2F6BED]">{showAttempts ? 'Hide' : 'Show'}</span>
          </button>
          {showAttempts && (
            <ul className="divide-y divide-[#EEF1F5] border-t border-[#EEF1F5]">
              {draft.attempts.map((a) => (
                <li key={a.attempt_no + a.stage} className="px-5 py-2.5 text-[13px]">
                  <div className="flex flex-wrap gap-x-3 gap-y-1 items-center">
                    <span className="font-medium">#{a.attempt_no}</span>
                    <span className={a.status === 'ok' ? 'text-[#1E8E5A]' : 'text-[#B4344C]'}>{a.stage} · {a.status}</span>
                    <span className="text-[#9AA0AE]">{a.model}</span>
                    {a.input_tokens != null && <span className="text-[#9AA0AE]">{a.input_tokens}→{a.output_tokens} tokens</span>}
                    {a.duration_ms != null && <span className="text-[#9AA0AE]">{(a.duration_ms / 1000).toFixed(1)}s</span>}
                  </div>
                  {a.error && <p className="mt-1 text-[12.5px] text-[#6B7280] break-words">{a.error}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editable && q && (
        <div className="rounded-xl border border-[#E6EAF0] bg-white p-5 flex flex-wrap items-end gap-4">
          <Field label="Points (blank = by difficulty)"><input className={`${input} w-40`} type="number" min={10} max={1000} value={limits.points} onChange={(e) => setLimits({ ...limits, points: e.target.value })} /></Field>
          <Field label="Time limit (ms)"><input className={`${input} w-32`} type="number" min={100} max={10000} value={limits.timeLimitMs} onChange={(e) => setLimits({ ...limits, timeLimitMs: e.target.value })} /></Field>
          <Field label="Memory (MB)"><input className={`${input} w-28`} type="number" min={16} max={1024} value={limits.memoryLimitMb} onChange={(e) => setLimits({ ...limits, memoryLimitMb: e.target.value })} /></Field>
          <div className="ml-auto flex gap-2">
            <button onClick={discard} disabled={busy} className={`${btn} bg-[#FDF0F2] text-[#B4344C] hover:bg-[#FBE4E8]`}>Discard</button>
            <button onClick={save} disabled={busy || !dirty} className={`${btn} bg-[#F2F6FF] text-[#2F6BED] hover:bg-[#E6EEFF]`}>Save edits</button>
            <button onClick={revalidate} disabled={busy} className={`${btn} bg-[#F2F6FF] text-[#2F6BED] hover:bg-[#E6EEFF]`}>{busy ? 'Working…' : 'Re-validate in judge'}</button>
            <button onClick={approve} disabled={busy} className={`${btn} bg-[#1E8E5A] text-white hover:bg-[#187A4C]`}>Approve &amp; publish</button>
          </div>
        </div>
      )}
      {draft.status === 'FAILED' && (
        <div className="flex justify-end">
          <button onClick={discard} disabled={busy} className={`${btn} bg-[#FDF0F2] text-[#B4344C]`}>Discard</button>
        </div>
      )}
    </div>
  );
}

function Field({ label: text, children }) {
  return (
    <label className="block">
      <span className={label}>{text}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}
