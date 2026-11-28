'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { fireCelebration } from '@/components/ui/Confetti';

const ToastContext = createContext({
  toast: () => {},
  celebrate: () => {},
  dismiss: () => {},
});

// Clean theme toasts: white card + coloured icon. Older callers still pass a sticker name; it is ignored.
const TONES = {
  brand: { icon: 'bolt', fg: 'text-[#0866FF]', bg: 'bg-[#F2F6FF]' },
  sky: { icon: 'bolt', fg: 'text-[#0866FF]', bg: 'bg-[#F2F6FF]' },
  mint: { icon: 'check', fg: 'text-[#22B39B]', bg: 'bg-[#E6F8F4]' },
  pink: { icon: 'alert', fg: 'text-[#EC4B67]', bg: 'bg-[#FDEDEF]' },
  sun: { icon: 'trophy', fg: 'text-[#C98A00]', bg: 'bg-[#FFF6E0]' },
  tangerine: { icon: 'alert', fg: 'text-[#F2845F]', bg: 'bg-[#FFF0EA]' },
};

let idSeq = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef({});

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    clearTimeout(timers.current[id]);
    delete timers.current[id];
  }, []);

  /**
   * toast({ title, message, sticker, tone, duration })
   * tone: brand | mint | pink | sun | sky | tangerine
   */
  const toast = useCallback(
    ({ title, message, sticker = 'star', tone = 'brand', duration = 4500 } = {}) => {
      const id = ++idSeq;
      setToasts((list) => [...list.slice(-3), { id, title, message, sticker, tone }]);
      timers.current[id] = setTimeout(() => dismiss(id), duration);
      return id;
    },
    [dismiss]
  );

  // Canvas confetti burst (canvas-confetti), skipped for users who prefer reduced motion
  const celebrate = useCallback(() => {
    fireCelebration();
  }, []);

  const value = useMemo(() => ({ toast, celebrate, dismiss }), [toast, celebrate, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div
        className="pointer-events-none fixed bottom-5 right-5 z-[60] flex flex-col items-end gap-3 w-[min(360px,calc(100vw-2.5rem))]"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const tone = TONES[t.tone] || TONES.brand;
          return (
            <div
              key={t.id}
              className="ws-font pointer-events-auto relative w-full rounded-xl border border-[#E6EAF0] bg-white pl-4 pr-9 py-3 shadow-[0_12px_32px_rgba(16,19,31,0.12)] animate-slide-in flex items-start gap-3"
            >
              <span className={`mt-0.5 w-8 h-8 shrink-0 rounded-full inline-flex items-center justify-center ${tone.bg} ${tone.fg}`}>
                <Icon name={tone.icon} size={16} strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold leading-snug text-[#10131F]">{t.title}</p>
                {t.message && <p className="mt-0.5 text-[13.5px] leading-snug text-[#6B7280]">{t.message}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss"
                className="absolute top-2 right-2 w-6 h-6 rounded-md text-[#9AA0AE] hover:text-[#10131F] hover:bg-[#F6F7F9] inline-flex items-center justify-center cursor-pointer"
              >
                <Icon name="close" size={13} strokeWidth={2} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

export default ToastProvider;
