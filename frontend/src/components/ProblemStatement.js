'use client';

import React, { useMemo, useState } from 'react';
import { DifficultyPill } from '@/components/EditorChrome';
import { Icon } from '@/components/ui/Icon';

/**
 * Math-friendly text, LeetCode style: <= → ≤, >= → ≥, != → ≠ and 10^4 → 10⁴ (superscript).
 * Only used for statement prose and inline `code`, never for raw test input/output.
 */
function prettyMath(text, keyPrefix = 'm') {
  if (!text) return text;
  const symbols = text.replace(/<=/g, '≤').replace(/>=/g, '≥').replace(/!=/g, '≠');
  const pieces = symbols.split(/(\d+\^-?\d+)/g);
  if (pieces.length === 1) return symbols;
  return pieces.map((piece, i) => {
    const pow = piece.match(/^(\d+)\^(-?\d+)$/);
    if (!pow) return piece;
    return (
      <span key={`${keyPrefix}-${i}`} className="whitespace-nowrap">
        {pow[1]}
        <sup className="text-[0.72em] leading-none ml-px">{pow[2]}</sup>
      </span>
    );
  });
}

/**
 * Renders inline markdown tokens: `code` and **bold**, with math symbols prettified.
 */
function renderInlineTokens(str) {
  if (!str) return null;
  const parts = str.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);

  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code key={idx} className="code-chip mx-0.5">
          {prettyMath(part.slice(1, -1), `c${idx}`)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1E2130]">
          {prettyMath(part.slice(2, -2), `b${idx}`)}
        </strong>
      );
    }
    return <span key={idx}>{prettyMath(part, `t${idx}`)}</span>;
  });
}

/** Small grey label + light monospace box, as used for example Input / Output. */
function IOBlock({ label, children }) {
  return (
    <div className="space-y-1">
      <div className="text-[14px] text-[#9AA0AE]">{label}</div>
      <pre className="inline-block max-w-full align-top px-3 py-1.5 rounded-md bg-[#F3F7FC] border border-[#E1E9F4] font-mono text-[13px] leading-[1.6] text-[#3F4452] whitespace-pre-wrap break-words overflow-x-auto custom-scrollbar">
        {children}
      </pre>
    </div>
  );
}

function SectionTitle({ children }) {
  return <h3 className="text-[15.5px] font-bold tracking-[-0.01em] text-[#10131F]">{children}</h3>;
}

const VISIBLE_TAGS = 5;

/**
 * Parses raw problem statement markdown into structured semantic blocks:
 * paragraphs, headings, LeetCode-style example cards, constraints, lists, code fences.
 */
function parseProblemMarkdown(markdown, problemTitle = '') {
  if (!markdown) return [];

  // Normalize newlines
  let text = markdown.replace(/\r\n/g, '\n').trim();

  // Strip leading redundant title heading if present (e.g. "### Two Sum")
  if (text.startsWith('#')) {
    const firstLineEnd = text.indexOf('\n');
    const firstLine = (firstLineEnd === -1 ? text : text.substring(0, firstLineEnd)).trim();
    const headingClean = firstLine.replace(/^#+\s*/, '').trim().toLowerCase();
    const titleClean = (problemTitle || '').trim().toLowerCase();
    if (!titleClean || headingClean === titleClean || headingClean.includes(titleClean)) {
      text = firstLineEnd === -1 ? '' : text.substring(firstLineEnd + 1).trim();
    }
  }

  const lines = text.split('\n');
  const blocks = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Standalone Code Fence (```lang ... ```)
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      i++;
      const codeLines = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i++; // skip closing fence
      }
      blocks.push({
        type: 'code',
        language: lang,
        content: codeLines.join('\n'),
      });
      continue;
    }

    // Helper to test if a line marks an Example header
    const isExampleHeader = (str) => {
      return (
        /^#{1,6}\s*Example\s*\d+/i.test(str) ||
        /^\*\*Example\s*\d+[:.]?.*\*\*$/i.test(str) ||
        /^Example\s*\d+:/i.test(str)
      );
    };

    // Helper to test if a line marks Constraints header
    const isConstraintsHeader = (str) => {
      return /^#{1,6}\s*Constraints:?/i.test(str) || /^\*\*Constraints:?\*\*$/i.test(str);
    };

    // 2. Heading or Example / Constraints Detection
    if (trimmed.startsWith('#') || isExampleHeader(trimmed) || isConstraintsHeader(trimmed)) {
      // Check Example
      if (isExampleHeader(trimmed)) {
        const cleanTitle = trimmed
          .replace(/^#+\s*/, '')
          .replace(/^\*\*/, '')
          .replace(/\*\*$/, '')
          .replace(/:$/, '')
          .trim();

        i++;
        const exampleLines = [];
        let insideFence = false;

        while (i < lines.length) {
          const peek = lines[i].trim();
          if (peek.startsWith('```')) {
            insideFence = !insideFence;
            i++;
            continue;
          }
          if (!insideFence) {
            if (
              peek.startsWith('#') ||
              isExampleHeader(peek) ||
              isConstraintsHeader(peek)
            ) {
              break;
            }
          }
          exampleLines.push(lines[i]);
          i++;
        }

        // Parse structured fields inside the example
        let inputStr = '';
        let outputStr = '';
        let explanationStr = '';
        const rawLines = [];

        let currentField = null;

        for (const eline of exampleLines) {
          const t = eline.trim();
          if (!t) continue;

          if (/^(\*\*)?Input:?(\*\*)?/i.test(t)) {
            currentField = 'input';
            inputStr = t.replace(/^(\*\*)?Input:?(\*\*)?\s*/i, '');
          } else if (/^(\*\*)?Output:?(\*\*)?/i.test(t)) {
            currentField = 'output';
            outputStr = t.replace(/^(\*\*)?Output:?(\*\*)?\s*/i, '');
          } else if (/^(\*\*)?Explanation:?(\*\*)?/i.test(t)) {
            currentField = 'explanation';
            explanationStr = t.replace(/^(\*\*)?Explanation:?(\*\*)?\s*/i, '');
          } else {
            // Continuation line for previous field if applicable
            if (currentField === 'explanation') {
              explanationStr += ' ' + t;
            } else if (currentField === 'input' && !outputStr) {
              inputStr += ' ' + t;
            } else if (currentField === 'output' && !explanationStr) {
              outputStr += ' ' + t;
            } else {
              rawLines.push(t);
            }
          }
        }

        blocks.push({
          type: 'example',
          title: cleanTitle || 'Example',
          input: inputStr,
          output: outputStr,
          explanation: explanationStr,
          rawLines,
        });
        continue;
      }

      // Check Constraints
      if (isConstraintsHeader(trimmed)) {
        i++;
        const constraintItems = [];
        while (i < lines.length) {
          const peek = lines[i].trim();
          if (!peek) {
            i++;
            continue;
          }
          if (peek.startsWith('#') || isExampleHeader(peek)) break;
          if (peek.startsWith('* ') || peek.startsWith('- ')) {
            constraintItems.push(peek.replace(/^[-*]\s*/, ''));
            i++;
          } else {
            constraintItems.push(peek);
            i++;
          }
        }
        blocks.push({
          type: 'constraints',
          items: constraintItems,
        });
        continue;
      }

      // Other Standard Heading
      const headingMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
      if (headingMatch) {
        blocks.push({
          type: 'heading',
          level: headingMatch[1].length,
          text: headingMatch[2].trim(),
        });
        i++;
        continue;
      }
    }

    // 3. Unordered list (- item or * item)
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const listItems = [];
      while (i < lines.length) {
        const peek = lines[i].trim();
        if (!peek) {
          if (
            i + 1 < lines.length &&
            (lines[i + 1].trim().startsWith('- ') || lines[i + 1].trim().startsWith('* '))
          ) {
            i++;
            continue;
          }
          break;
        }
        if (peek.startsWith('- ') || peek.startsWith('* ')) {
          listItems.push(peek.replace(/^[-*]\s*/, ''));
          i++;
        } else {
          break;
        }
      }
      blocks.push({
        type: 'unordered-list',
        items: listItems,
      });
      continue;
    }

    // 4. Ordered list (1. item, 2. item)
    if (/^\d+\.\s+/.test(trimmed)) {
      const listItems = [];
      while (i < lines.length) {
        const peek = lines[i].trim();
        if (!peek) {
          if (i + 1 < lines.length && /^\d+\.\s+/.test(lines[i + 1].trim())) {
            i++;
            continue;
          }
          break;
        }
        if (/^\d+\.\s+/.test(peek)) {
          listItems.push(peek.replace(/^\d+\.\s*/, ''));
          i++;
        } else {
          break;
        }
      }
      blocks.push({
        type: 'ordered-list',
        items: listItems,
      });
      continue;
    }

    // 5. Paragraph
    const paraLines = [];
    while (i < lines.length) {
      const peek = lines[i].trim();
      if (!peek) break;
      if (
        peek.startsWith('#') ||
        peek.startsWith('```') ||
        peek.startsWith('- ') ||
        peek.startsWith('* ') ||
        /^\d+\.\s+/.test(peek) ||
        isExampleHeader(peek) ||
        isConstraintsHeader(peek)
      ) {
        break;
      }
      paraLines.push(peek);
      i++;
    }
    blocks.push({
      type: 'paragraph',
      text: paraLines.join(' '),
    });
  }

  return blocks;
}

/**
 * Question panel: title, difficulty, switcher, tags, statement, examples, constraints.
 * Optional problem switcher via index / total / onPrev / onNext.
 */
export default function ProblemStatement({ problem, index = 0, total, onPrev, onNext }) {
  const [showAllTags, setShowAllTags] = useState(false);

  const {
    title = '',
    difficulty = 'MEDIUM',
    points = 100,
    timeLimitMs = 2000,
    memoryLimitMb = 256,
    statementMarkdown = '',
    sampleTestCases = [],
    tags = [],
  } = problem || {};

  const blocks = useMemo(() => {
    return parseProblemMarkdown(statementMarkdown, title);
  }, [statementMarkdown, title]);

  if (!problem) {
    return <div className="p-8 text-center text-[14.5px] text-[#9AA0AE]">Fetching the puzzle…</div>;
  }

  const hasExampleBlocks = blocks.some((b) => b.type === 'example');
  const tagList = Array.isArray(tags) ? tags : Array.from(tags || []);
  const visibleTags = showAllTags ? tagList : tagList.slice(0, VISIBLE_TAGS);
  const hiddenTagCount = tagList.length - visibleTags.length;
  const hasSwitcher = typeof total === 'number' && total > 0;

  const navBtn =
    'w-6 h-6 inline-flex items-center justify-center rounded-md border border-[#E4E7EC] bg-white text-[#8F939C] hover:text-[#1E2130] hover:border-[#C9CED6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer';

  return (
    <div className="min-h-full flex flex-col select-text">
      <div className="flex-1 px-5 pt-5 pb-8 space-y-5">
        {/* Header */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-[19px] font-bold tracking-[-0.02em] text-[#0B0D14] leading-snug truncate">{title}</h1>
              <DifficultyPill value={difficulty} />
            </div>
            {hasSwitcher && (
              <span className="text-[14px] text-[#9AA0AE] whitespace-nowrap">
                Problem {index + 1}/{total}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-[14px] text-[#A3A7B1]">
              <span className="inline-flex items-center gap-1" title="Points">
                <Icon name="trophy" size={17} strokeWidth={1.5} />
                {points} pts
              </span>
            </div>

            {hasSwitcher && total > 1 && (
              <div className="flex items-center gap-1">
                <button type="button" onClick={onPrev} disabled={index === 0} aria-label="Previous problem" className={navBtn}>
                  <Icon name="chevronLeft" size={14} strokeWidth={1.6} />
                </button>
                <button type="button" onClick={onNext} disabled={index >= total - 1} aria-label="Next problem" className={navBtn}>
                  <Icon name="chevronRight" size={14} strokeWidth={1.6} />
                </button>
              </div>
            )}
          </div>

          {tagList.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {visibleTags.map((tag) => (
                  <span
                    key={tag}
                    className="h-6 px-2.5 inline-flex items-center rounded bg-[#EEF1F5] text-[11.5px] font-medium tracking-[0.04em] uppercase text-[#5C6A78]"
                  >
                    {tag}
                  </span>
                ))}
                {hiddenTagCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllTags(true)}
                    className="h-6 px-2 inline-flex items-center rounded bg-[#F2F6FF] text-[#0866FF] text-[11.5px] font-medium cursor-pointer"
                  >
                    +{hiddenTagCount}
                  </button>
                )}
              </div>
              {tagList.length > VISIBLE_TAGS && (
                <button
                  type="button"
                  onClick={() => setShowAllTags((v) => !v)}
                  className="text-[14px] font-semibold text-[#0866FF] hover:text-[#0866FF] cursor-pointer"
                >
                  {showAllTags ? 'Show Less' : 'Show More'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Statement body */}
        <div className="space-y-5 text-[15px] leading-[1.75] text-[#5D6375]">
          {blocks.map((block, idx) => {
            switch (block.type) {
              case 'paragraph':
                return <p key={idx}>{renderInlineTokens(block.text)}</p>;

              case 'example':
                return (
                  <div key={idx} className="space-y-2">
                    <SectionTitle>{block.title}</SectionTitle>
                    {block.input && <IOBlock label="Input">{block.input}</IOBlock>}
                    {block.output && <IOBlock label="Output">{block.output}</IOBlock>}
                    {block.explanation && (
                      <div className="space-y-0.5">
                        <div className="text-[14px] text-[#9AA0AE]">Explanation</div>
                        <p>{renderInlineTokens(block.explanation)}</p>
                      </div>
                    )}
                    {block.rawLines && block.rawLines.length > 0 && (
                      <div className="space-y-1 font-mono text-[13px] whitespace-pre-wrap">
                        {block.rawLines.map((l, li) => (
                          <div key={li}>{renderInlineTokens(l)}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );

              case 'constraints':
                return (
                  <div key={idx} className="space-y-2">
                    <SectionTitle>Constraints</SectionTitle>
                    <ul className="space-y-2">
                      {block.items.map((item, cIdx) => (
                        <li key={cIdx} className="flex gap-2.5">
                          <span className="mt-[9px] w-1 h-1 rounded-full bg-[#5D6375] shrink-0" />
                          <span>{renderInlineTokens(item)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );

              case 'heading': {
                const Tag = block.level <= 2 ? 'h2' : block.level === 3 ? 'h3' : 'h4';
                return (
                  <Tag key={idx} className="text-[15px] font-semibold text-[#1E2130] pt-1">
                    {block.text}
                  </Tag>
                );
              }

              case 'unordered-list':
                return (
                  <ul key={idx} className="space-y-1.5">
                    {block.items.map((item, lIdx) => (
                      <li key={lIdx} className="flex gap-2.5">
                        <span className="mt-[9px] w-1 h-1 rounded-full bg-[#5D6375] shrink-0" />
                        <span>{renderInlineTokens(item)}</span>
                      </li>
                    ))}
                  </ul>
                );

              case 'ordered-list':
                return (
                  <ol key={idx} className="list-decimal pl-5 space-y-1.5 marker:text-[#A3A7B1]">
                    {block.items.map((item, lIdx) => (
                      <li key={lIdx}>{renderInlineTokens(item)}</li>
                    ))}
                  </ol>
                );

              case 'code':
                return (
                  <pre
                    key={idx}
                    className="px-3 py-2 rounded-md bg-[#F3F7FC] border border-[#E1E9F4] font-mono text-[13px] leading-[1.6] text-[#3F4452] overflow-x-auto custom-scrollbar whitespace-pre"
                  >
                    {block.content}
                  </pre>
                );

              default:
                return null;
            }
          })}
        </div>

        {/* Fallback sample cases if the statement has no embedded examples */}
        {!hasExampleBlocks && sampleTestCases && sampleTestCases.length > 0 && (
          <div className="space-y-5 text-[15px] text-[#5D6375]">
            {sampleTestCases.map((stc, sIdx) => (
              <div key={stc.id || sIdx} className="space-y-2">
                <SectionTitle>{sampleTestCases.length > 1 ? `Example ${sIdx + 1}` : 'Example'}</SectionTitle>
                <IOBlock label="Input">{stc.input}</IOBlock>
                <IOBlock label="Output">{stc.expectedOutput}</IOBlock>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="sticky bottom-0 shrink-0 border-t border-[#EEF1F5] bg-[#FEFEFE] px-5 h-14 flex items-center justify-between gap-3 text-[14px] text-[#9AA0AE]">
        <span>
          Time limit <span className="font-medium text-[#0866FF]">{(timeLimitMs / 1000).toFixed(1)} s</span>
        </span>
        <span>
          Memory <span className="font-medium text-[#0866FF]">{memoryLimitMb} MB</span>
        </span>
      </div>
    </div>
  );
}
