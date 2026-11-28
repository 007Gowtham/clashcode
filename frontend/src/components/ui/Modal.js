'use client';

import { useEffect } from 'react';
import { Icon } from '@/components/ui/Icon';

/** Dialog in the clean theme. Older callers may still pass `sticker`; it is ignored. */
export function Modal({ isOpen, onClose, title, description, children, maxWidth = 'max-w-md' }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="ws-font fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="fixed inset-0 bg-[rgba(16,19,31,0.35)]" onClick={onClose} />

      <div className={`relative w-full ${maxWidth} max-h-[calc(100vh-2rem)] z-10`}>
        <div className="max-h-[calc(100vh-2rem)] overflow-y-auto bg-white border border-[#E6EAF0] rounded-xl shadow-[0_20px_48px_rgba(16,19,31,0.16)]">
          <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-[#EEF1F5]">
            <div className="pr-6">
              <h2 className="text-[18px] font-semibold text-[#10131F] leading-snug">{title}</h2>
              {description && <p className="mt-1 text-[14px] text-[#6B7280]">{description}</p>}
            </div>
            <button
              onClick={onClose}
              className="-mr-1.5 w-8 h-8 inline-flex items-center justify-center rounded-md text-[#9AA0AE] hover:text-[#10131F] hover:bg-[#F6F7F9] cursor-pointer shrink-0"
              aria-label="Close"
            >
              <Icon name="close" size={16} strokeWidth={2} />
            </button>
          </div>
          <div className="px-6 py-5 text-[14.5px] text-[#3F4452]">{children}</div>
        </div>
      </div>
    </div>
  );
}

export default Modal;
