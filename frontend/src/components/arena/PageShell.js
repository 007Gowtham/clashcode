'use client';

import { useAuth } from '@/context/AuthContext';
import { Avatar } from '@/components/ui/Avatar';
import { IconRail } from '@/components/arena/IconRail';

/**
 * Standard page frame in the clean theme: icon rail, 64px header with a big title,
 * actions + avatar on the right, and a scrollable body.
 */
export function PageShell({ active, title, subtitle, actions, children, bodyClassName = '' }) {
  const { user } = useAuth();
  return (
    <div className="ws-font h-full w-full flex bg-white text-[#10131F] antialiased">
      <IconRail active={active} />
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 shrink-0 border-b border-[#EEF1F5] px-6 flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-3 min-w-0">
            <h1 className="text-[25px] font-bold tracking-[-0.025em] text-[#0B0D14] truncate">{title}</h1>
            {subtitle && <span className="hidden sm:inline text-[14px] text-[#9AA0AE] truncate">{subtitle}</span>}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {actions}
            {user && (
              <span className="relative" title={user.username}>
                <Avatar name={user.displayName || user.username} avatar={user.avatarKey} size="sm" plain className="ring-2 ring-white" />
                <span className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-white" />
              </span>
            )}
          </div>
        </header>
        <div className={`flex-1 min-h-0 overflow-y-auto question-scrollbar bg-[#FDFDFE] ${bodyClassName}`}>{children}</div>
      </div>
    </div>
  );
}

/** Underline tab used in filter cards (e.g. All / Easy / Medium / Hard). */
export function UnderlineTab({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative h-11 px-1 mr-6 text-[14.5px] cursor-pointer transition-colors after:absolute after:left-0 after:right-0 after:-bottom-px after:h-[2px] after:rounded-full ${
        active ? 'text-[#0866FF] font-medium after:bg-[#0866FF]' : 'text-[#9AA0AE] hover:text-[#3F4452] after:bg-transparent'
      }`}
    >
      {children}
    </button>
  );
}

export default PageShell;
