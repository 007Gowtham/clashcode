'use client';

import { useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { ResizeHandle } from '@/components/EditorChrome';
import { IconRail } from '@/components/arena/IconRail';

/**
 * Coding workspace shared by practice and live contests (layout of the reference image).
 *
 *  ┌────┬ header: ← title [pills] meta          avatars · Invite · ⏱ · ⋮ ┬──────┐
 *  │ R  │ question tabs        ┃ editor tabs (Me, teammates)              │ R    │
 *  │ A  │ question             ┃ code editor                              │ A    │
 *  │ I  │                      ┃ test cases                               │ I    │
 *  │ L  │ footer               ┃ tools · language          Run · Submit   │ L    │
 *  └────┴──────────────────────┴──────────────────────────────────────────┴──────┘
 */
export function ArenaShell({
  activeNav = 'problems',
  headerLeft,
  headerRight,
  questTabs,
  questContent,
  editorTabs,
  editor,
  consoleSlot,
  toolbar,
  rightRail,
  leftWidth = 30,
  onStartHorizontalDrag,
  workspaceRef,
}) {
  const [railOpen, setRailOpen] = useState(true);

  return (
    <div className="ws-font h-full w-full overflow-hidden flex bg-white text-[#10131F] antialiased">
      <IconRail active={activeNav} />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header */}
        <header className="h-[60px] shrink-0 border-b border-[#EEF1F5] px-5 flex items-center justify-between gap-4 select-none">
          <div className="flex items-center gap-3 min-w-0">{headerLeft}</div>
          <div className="flex items-center gap-2.5 shrink-0">{headerRight}</div>
        </header>

        <div className="flex-1 min-h-0 flex">
          <div ref={workspaceRef} className="flex-1 min-w-0 min-h-0 flex flex-col md:flex-row">
            {/* Question panel */}
            <section
              style={{ '--qw': `${leftWidth}%` }}
              className="w-full h-[45%] md:h-full md:w-[var(--qw)] md:min-w-[360px] shrink-0 min-h-0 flex flex-col overflow-hidden bg-[#FEFEFE] border-b md:border-b-0 border-[#EEF1F5]"
            >
              <div className="ws-card-head border-b border-[#EEF1F5]" style={{ background: '#FEFEFE' }}>
                {questTabs}
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto question-scrollbar">{questContent}</div>
            </section>

            <ResizeHandle direction="vertical" onMouseDown={onStartHorizontalDrag} />

            {/* Editor column */}
            <section className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              <div className="ws-card-head">{editorTabs}</div>
              <div className="flex-1 min-h-[160px] relative flex flex-col overflow-hidden">{editor}</div>
              {consoleSlot}
              {toolbar}
            </section>
          </div>

          {rightRail && (
            <aside
              className={`hidden lg:flex shrink-0 border-l border-[#EEF1F5] flex-col items-center pt-3 pb-3 gap-3 overflow-y-auto transition-[width] ${
                railOpen ? 'w-[68px]' : 'w-[40px]'
              }`}
            >
              <button
                type="button"
                onClick={() => setRailOpen((v) => !v)}
                aria-label={railOpen ? 'Collapse players' : 'Expand players'}
                className="w-7 h-7 mb-2 inline-flex items-center justify-center rounded-md text-[#A3A7B1] hover:text-[#3F4452] hover:bg-[#F6F7F9] cursor-pointer"
              >
                <Icon name={railOpen ? 'chevronsRight' : 'chevronsLeft'} size={15} strokeWidth={1.6} />
              </button>
              {railOpen && rightRail}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}

export default ArenaShell;
