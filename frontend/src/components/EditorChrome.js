'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';

/*
 * Shared pieces of the full-screen coding workspace (clean editor style).
 * Palette sampled from the reference design.
 */

export const LANGUAGE_OPTIONS = [
  { value: 'PYTHON', label: 'Python 3' },
  { value: 'JAVA', label: 'Java 21' },
  { value: 'CPP', label: 'C++ 20' },
  { value: 'JAVASCRIPT', label: 'JavaScript' },
];

/** Soft pill tab for panel headers (Problem / Submissions / Me / teammates). */
export function PanelTab({ active, onClick, children }) {
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`h-8 px-3.5 inline-flex items-center gap-2 rounded-md text-[14px] whitespace-nowrap transition-colors duration-150 ${
        onClick ? 'cursor-pointer' : ''
      } ${active ? 'bg-[#F2F6FF] text-[#2F6BED] font-medium' : 'text-[#9AA0AE] hover:text-[#5D6375]'}`}
    >
      {children}
    </Tag>
  );
}

const DIFFICULTY_STYLE = {
  EASY: 'bg-[#E6F8F4] text-[#22B39B]',
  MEDIUM: 'bg-[#FFF0EA] text-[#F2845F]',
  HARD: 'bg-[#FDEDEF] text-[#EC4B67]',
};

/** Tiny uppercase tag, as in "EASY" / "MEDIUM" next to titles. */
export function DifficultyPill({ value, className = '' }) {
  if (!value) return null;
  const key = String(value).toUpperCase();
  return (
    <span
      className={`h-[22px] px-2 inline-flex items-center rounded text-[11px] font-medium tracking-[0.04em] uppercase ${
        DIFFICULTY_STYLE[key] || 'bg-[#F2F6FF] text-[#0866FF]'
      } ${className}`}
    >
      {key}
    </span>
  );
}

/** Thin divider with a small grip in the middle. */
export function ResizeHandle({ direction = 'vertical', onMouseDown }) {
  // A 1px divider line with a small grip; the hit area is wider than the line.
  if (direction === 'vertical') {
    return (
      <div
        onMouseDown={onMouseDown}
        title="Drag to resize"
        className="group relative hidden md:flex w-[9px] -mx-[4px] h-full z-10 cursor-col-resize items-center justify-center shrink-0 select-none"
      >
        <span className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-[#EEF1F5] group-hover:bg-[#0866FF] transition-colors" />
        <span className="relative w-[5px] h-7 rounded-full border border-[#E4E7EC] bg-white group-hover:border-[#0866FF]" />
      </div>
    );
  }
  return (
    <div
      onMouseDown={onMouseDown}
      title="Drag to resize"
      className="group relative flex h-[9px] -my-[4px] w-full z-10 cursor-row-resize items-center justify-center shrink-0 select-none"
    >
      <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-[#EEF1F5] group-hover:bg-[#0866FF] transition-colors" />
      <span className="relative h-[5px] w-7 rounded-full border border-[#E4E7EC] bg-white group-hover:border-[#0866FF]" />
    </div>
  );
}

/** Language picker: button + menu that opens upwards from the bottom toolbar. */
export function LanguageSelect({ value, onChange, disabled = false, placement = 'up' }) {
  const [open, setOpen] = useState(false);
  const current = LANGUAGE_OPTIONS.find((o) => o.value === value) || LANGUAGE_OPTIONS[0];

  const choose = (v) => {
    setOpen(false);
    if (v !== value) onChange(v);
  };

  return (
    <div className="relative" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Language: ${current.label}`}
        className={`h-8 w-[150px] pl-3 pr-2.5 inline-flex items-center justify-between gap-2 rounded-md border bg-white text-[13.5px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
          open ? 'border-[#0866FF] text-[#3F4452]' : 'border-[#E4E7EC] text-[#9AA0AE] hover:text-[#5D6375] hover:border-[#C9CED6]'
        }`}
      >
        {current.label}
        <svg width="8" height="5" viewBox="0 0 8 5" aria-hidden="true" className="fill-[#8F939C] shrink-0">
          <path d="M0 0h8L4 5z" />
        </svg>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <ul
            role="listbox"
            aria-label="Choose a language"
            className={`absolute ${placement === 'down' ? 'top-11' : 'bottom-11'} left-0 z-40 w-56 rounded-xl border border-[#E4E7EC] bg-white p-1.5 shadow-[0_12px_32px_rgba(16,19,31,0.12)]`}
          >
            {LANGUAGE_OPTIONS.map((opt) => {
              const selected = opt.value === value;
              return (
                <li key={opt.value} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onClick={() => choose(opt.value)}
                    className={`w-full h-10 px-3 inline-flex items-center gap-2.5 rounded-lg text-[14.5px] cursor-pointer ${
                      selected ? 'bg-[#F2F6FF] text-[#0866FF] font-medium' : 'text-[#3F4452] hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <span className="flex-1 text-left">{opt.label}</span>
                    {selected && <Icon name="check" size={16} strokeWidth={2.2} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function ToolButton({ icon, label, onClick, active, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`w-9 h-9 inline-flex items-center justify-center rounded-md cursor-pointer transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${
        active ? 'bg-[#F2F6FF] text-[#2F6BED]' : 'text-[#8F939C] hover:text-[#3F4452] hover:bg-[#F6F7F9]'
      }`}
    >
      <Icon name={icon} size={19} strokeWidth={1.5} />
    </button>
  );
}

/**
 * Bottom bar of the code editor, as in the reference:
 * tool icons + language select on the left, Run (soft) and Submit (solid) on the right.
 */
export function EditorToolbar({
  language,
  onLanguageChange,
  onRun,
  onSubmit,
  onReset,
  onFormat,
  consoleOpen,
  onToggleConsole,
  note = null,
  executing = false,
  disabled = false,
}) {
  return (
    <div className="h-14 shrink-0 border-t border-[#EEF1F5] bg-white px-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-1.5 min-w-0">
        {onToggleConsole && (
          <ToolButton icon="terminal" label={consoleOpen ? 'Hide test cases' : 'Show test cases'} active={consoleOpen} onClick={onToggleConsole} />
        )}
        {onFormat && <ToolButton icon="braces" label="Tidy indentation" onClick={onFormat} disabled={executing} />}
        {onReset && <ToolButton icon="reset" label="Reset to the starter code" onClick={onReset} disabled={executing} />}
        {onLanguageChange && (
          <div className="ml-3">
            <LanguageSelect value={language} onChange={onLanguageChange} disabled={executing} />
          </div>
        )}
        {note && <span className="ml-3 text-[12.5px] text-[#A3A7B1] truncate">{note}</span>}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onRun}
          disabled={disabled || executing}
          title="Run on the sample test cases (Ctrl + Enter)"
          className="h-8 px-4 rounded-md bg-[#F2F6FF] text-[#2F6BED] text-[14px] hover:bg-[#E6EEFF] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
        >
          {executing ? 'Running…' : 'Run'}
        </button>
        <button
          type="button"
          onClick={onSubmit}
          disabled={disabled || executing}
          className="h-8 px-4 rounded-md bg-[#0866FF] text-white text-[14px] font-medium hover:bg-[#0657D9] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
        >
          {executing ? 'Judging…' : 'Submit'}
        </button>
      </div>
    </div>
  );
}

/** Countdown pill. Turns red under 5 minutes. */
export function TimerPill({ time, urgent = false }) {
  return (
    <span
      className={`h-9 px-3 inline-flex items-center gap-1.5 rounded-md border text-[14.5px] font-medium tabular-nums ${
        urgent ? 'border-[#F8C9D2] bg-[#FDEDEF] text-[#EC4B67]' : 'border-[#E4E7EC] bg-white text-[#1E2130]'
      }`}
      title="Time left"
    >
      <Icon name="clock" size={15} strokeWidth={1.6} className={urgent ? 'animate-blink' : 'text-[#9AA0AE]'} />
      {time}
    </span>
  );
}

/**
 * Practice stopwatch, LeetCode style: a stopwatch icon until you start it,
 * then [pause/resume] 00:00:00 [reset] in a soft grey group. Reset goes back to the icon.
 */
export function ElapsedTimer() {
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  if (!started) {
    return (
      <button
        type="button"
        onClick={() => {
          setStarted(true);
          setRunning(true);
        }}
        aria-label="Start timer"
        title="Start timer"
        className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#5D6375] hover:text-[#10131F] hover:bg-[#F2F3F5] cursor-pointer"
      >
        <Icon name="clock" size={19} strokeWidth={1.6} />
      </button>
    );
  }

  const pad = (n) => String(n).padStart(2, '0');
  const time = `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
  const btn = 'w-7 h-7 inline-flex items-center justify-center rounded text-[#5D6375] hover:text-[#10131F] hover:bg-white cursor-pointer';
  return (
    <div className="h-9 px-1 inline-flex items-center gap-0.5 rounded-md bg-[#F2F3F5]" title="Practice timer">
      <button
        type="button"
        onClick={() => setRunning((r) => !r)}
        aria-label={running ? 'Pause timer' : 'Resume timer'}
        title={running ? 'Pause' : 'Resume'}
        className={btn}
      >
        <Icon name={running ? 'pause' : 'play'} size={13} />
      </button>
      <span className={`px-1 text-[14px] font-medium tabular-nums ${running ? 'text-[#1E2130]' : 'text-[#9AA0AE]'}`}>{time}</span>
      <button
        type="button"
        onClick={() => {
          setRunning(false);
          setSeconds(0);
          setStarted(false);
        }}
        aria-label="Reset timer"
        title="Reset"
        className={btn}
      >
        <Icon name="reset" size={14} strokeWidth={1.8} />
      </button>
    </div>
  );
}

/** ⋮ menu for the top bar. items: [{ label, icon, href } | { label, icon, onClick, danger }] */
export function HeaderMenu({ items = [], children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="More options"
        className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#5D6375] hover:text-[#10131F] hover:bg-[#F6F7F9] cursor-pointer"
      >
        <Icon name="more" size={18} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-40 w-56 rounded-lg border border-[#E4E7EC] bg-white shadow-[0_8px_24px_rgba(16,19,31,0.08)] p-1 text-[14px]">
            {children}
            {items.map((item) =>
              item.href ? (
                <Link
                  key={item.label}
                  href={item.href}
                  className="flex items-center gap-2 px-3 h-9 rounded-md text-[#3F4452] hover:bg-[#F6F7F9]"
                >
                  {item.icon && <Icon name={item.icon} size={15} strokeWidth={1.6} className="text-[#A3A7B1]" />}
                  {item.label}
                </Link>
              ) : (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    item.onClick?.();
                  }}
                  className={`w-full flex items-center gap-2 px-3 h-9 rounded-md cursor-pointer ${
                    item.danger ? 'text-[#EC4B67] hover:bg-[#FDEDEF]' : 'text-[#3F4452] hover:bg-[#F6F7F9]'
                  }`}
                >
                  {item.icon && <Icon name={item.icon} size={15} strokeWidth={1.6} />}
                  {item.label}
                </button>
              )
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Re-indent code: tabs → 4 spaces, strip trailing spaces, collapse 3+ blank lines. */
export function tidyCode(code = '') {
  return code
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, '    ')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}
