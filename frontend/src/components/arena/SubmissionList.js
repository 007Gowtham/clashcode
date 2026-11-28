'use client';

import { Avatar } from '@/components/ui/Avatar';
import { LANGUAGE_OPTIONS } from '@/components/EditorChrome';
import { formatRuntime, formatMemory } from '@/lib/funCopy';

const LANG_LABEL = Object.fromEntries(LANGUAGE_OPTIONS.map((o) => [o.value, o.label]));

function verdictStyle(sub) {
  if (sub.verdict === 'ACCEPTED') return 'bg-[#E6F8F4] text-[#22B39B]';
  if (sub.status === 'DONE' || sub.verdict) return 'bg-[#FDEDEF] text-[#EC4B67]';
  return 'bg-[#F2F4F7] text-[#8F939C]';
}

function verdictText(sub) {
  if (sub.verdict === 'ACCEPTED') return 'Accepted';
  const raw = (sub.verdict || sub.status || '').replace(/_/g, ' ').toLowerCase();
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function when(iso) {
  if (!iso) return '--:--';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Submissions table for the question panel.
 * showUser = true lists everyone's submissions (contest); false lists only mine (practice).
 */
export default function SubmissionList({ submissions = [], loading = false, showUser = false, emptyText, onSelect }) {
  return (
    <div className="px-5 py-4">
      {loading ? (
        <div className="space-y-2 pt-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 rounded-md bg-[#F6F7F9] animate-pulse" />
          ))}
        </div>
      ) : submissions.length === 0 ? (
        <p className="py-12 text-center text-[14.5px] text-[#9AA0AE]">{emptyText || 'No submissions yet.'}</p>
      ) : (
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-left text-[12.5px] text-[#9AA0AE]">
              <th className="font-normal py-2 pr-2">{showUser ? 'Player' : 'Status'}</th>
              {showUser && <th className="font-normal py-2 pr-2">Status</th>}
              <th className="font-normal py-2 pr-2 hidden xl:table-cell">Language</th>
              <th className="font-normal py-2 pr-2">Runtime</th>
              <th className="font-normal py-2 pr-2 hidden 2xl:table-cell">Memory</th>
              <th className="font-normal py-2 text-right">{showUser ? 'Score' : 'Time'}</th>
            </tr>
          </thead>
          <tbody>
            {submissions.map((sub) => {
              const badge = (
                <div className="flex flex-col gap-0.5">
                  <span className={`self-start h-5 px-1.5 inline-flex items-center rounded text-[12px] font-medium ${verdictStyle(sub)}`}>
                    {verdictText(sub)}
                  </span>
                  {sub.totalCount > 0 && (
                    <span className="text-[12px] text-[#A3A7B1]">
                      {sub.passedCount ?? 0}/{sub.totalCount} tests
                    </span>
                  )}
                </div>
              );
              return (
                <tr
                  key={sub.id}
                  onClick={onSelect ? () => onSelect(sub) : undefined}
                  className={`border-t border-[#EFF1F4] align-middle ${onSelect ? 'cursor-pointer hover:bg-[#F8FAFD]' : ''}`}
                >
                  {showUser ? (
                    <>
                      <td className="py-2.5 pr-2">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Avatar name={sub.username || 'Player'} size="xs" plain />
                          <span className="truncate max-w-[110px] text-[#1E2130] font-medium">{sub.username || 'Player'}</span>
                        </span>
                      </td>
                      <td className="py-2.5 pr-2">{badge}</td>
                    </>
                  ) : (
                    <td className="py-2.5 pr-2">{badge}</td>
                  )}
                  <td className="py-2.5 pr-2 text-[#5D6375] hidden xl:table-cell">{LANG_LABEL[sub.language] || sub.language || '—'}</td>
                  <td className="py-2.5 pr-2 text-[#5D6375] tabular-nums">{sub.status === 'DONE' ? formatRuntime(sub.runtimeMs) : '—'}</td>
                  <td className="py-2.5 pr-2 text-[#5D6375] tabular-nums hidden 2xl:table-cell">
                    {sub.status === 'DONE' ? formatMemory(sub.memoryKb) : '—'}
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {showUser ? (
                      <span className="font-semibold text-[#1E2130]">{sub.score ?? 0}</span>
                    ) : (
                      <span className="text-[#9AA0AE]">{when(sub.createdAt)}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
