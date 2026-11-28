'use client';

import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';

const NAV = [
  { key: 'dashboard', href: '/dashboard', icon: 'message', label: 'Dashboard · global chat' },
  { key: 'problems', href: '/problems', icon: 'fileCode', label: 'Problems' },
];

/** Slim left rail: logo + Dashboard and Problems, shared by every page in the clean theme. */
export function IconRail({ active }) {
  return (
    <nav className="hidden md:flex w-[64px] shrink-0 border-r border-[#EEF1F5] bg-white flex-col items-center pt-5 gap-2.5">
      <Link
        href="/dashboard"
        aria-label="ClashCode home"
        className="w-8 h-8 mb-6 inline-flex items-center justify-center rounded-lg bg-[#0866FF] text-white"
      >
        <Icon name="code" size={17} strokeWidth={2.5} />
      </Link>
      {NAV.map((item) => {
        const isActive = item.key === active;
        return (
          <Link
            key={item.key}
            href={item.href}
            title={item.label}
            aria-label={item.label}
            aria-current={isActive ? 'page' : undefined}
            className={`w-10 h-10 inline-flex items-center justify-center rounded-lg transition-colors ${
              isActive ? 'bg-[#F2F6FF] text-[#0866FF]' : 'text-[#B1B3BA] hover:text-[#5D6375] hover:bg-[#F6F7F9]'
            }`}
          >
            <Icon name={item.icon} size={20} strokeWidth={1.5} />
          </Link>
        );
      })}
    </nav>
  );
}

export default IconRail;
