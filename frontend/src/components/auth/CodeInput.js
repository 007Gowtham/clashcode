'use client';

import { useRef } from 'react';

/**
 * Six separate digit boxes for an emailed code. Supports typing, backspace, arrow keys and pasting the whole code.
 * value is a string of up to 6 digits; onChange receives the new string; onComplete fires when all 6 are filled.
 */
export default function CodeInput({ value, onChange, onComplete, disabled = false, invalid = false, autoFocus = true }) {
  const refs = useRef([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  const setAt = (index, digit) => {
    const next = digits.slice();
    next[index] = digit;
    const joined = next.join('').slice(0, 6);
    onChange(joined);
    if (joined.length === 6 && digit) onComplete?.(joined);
  };

  const focus = (i) => refs.current[Math.max(0, Math.min(5, i))]?.focus();

  const handleChange = (i, e) => {
    const raw = e.target.value.replace(/\D/g, '');
    if (!raw) return;
    if (raw.length > 1) {
      // pasted or autofilled several digits
      const merged = (digits.slice(0, i).join('') + raw).slice(0, 6);
      onChange(merged);
      focus(merged.length);
      if (merged.length === 6) onComplete?.(merged);
      return;
    }
    setAt(i, raw);
    if (i < 5) focus(i + 1);
  };

  const handleKey = (i, e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[i]) {
        const next = digits.slice();
        next[i] = '';
        onChange(next.join(''));
      } else if (i > 0) {
        const next = digits.slice();
        next[i - 1] = '';
        onChange(next.join(''));
        focus(i - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      focus(i - 1);
    } else if (e.key === 'ArrowRight') {
      focus(i + 1);
    }
  };

  const handlePaste = (e) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    focus(pasted.length);
    if (pasted.length === 6) onComplete?.(pasted);
  };

  return (
    <div className="flex items-center justify-between gap-2 sm:gap-2.5" onPaste={handlePaste}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKey(i, e)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && i === 0}
          disabled={disabled}
          aria-label={`Digit ${i + 1}`}
          maxLength={6}
          className={`w-full min-w-0 h-14 sm:h-[60px] rounded-xl border bg-white text-center font-heading text-[24px] font-bold text-[#10131F] transition-[border-color,box-shadow] focus:outline-none disabled:bg-[#F9FAFB] ${
            invalid
              ? 'border-[#EC4B67] focus:shadow-[0_0_0_4px_rgba(236,75,103,0.14)]'
              : d
                ? 'border-[#0866FF]/50 focus:border-[#0866FF] focus:shadow-[0_0_0_4px_rgba(8,102,255,0.12)]'
                : 'border-[#E4E7EC] focus:border-[#0866FF] focus:shadow-[0_0_0_4px_rgba(8,102,255,0.12)]'
          }`}
        />
      ))}
    </div>
  );
}
