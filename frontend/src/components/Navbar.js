'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { roomsApi } from '@/lib/api';
import { Icon, LogoMark } from '@/components/ui/Icon';
import { Avatar } from '@/components/ui/Avatar';
import { useToast } from '@/components/fun/Toaster';
import { pick } from '@/lib/funCopy';

/** Hover label shown to the right of a rail button. */
function RailTip({ children }) {
  return (
    <span className="pointer-events-none absolute left-full ml-3 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border-2 border-ink bg-fg px-2.5 py-1 font-display text-[13px] font-bold text-sun opacity-0 shadow-chip transition-opacity duration-150 group-hover:opacity-100 z-50">
      {children}
    </span>
  );
}

// Each rail item gets its own candy colour when active
const ACTIVE_TONES = {
  brand: 'bg-brand text-white',
  pink: 'bg-pink text-white',
  sun: 'bg-sun text-fg',
  mint: 'bg-mint text-fg',
};

function RailLink({ href, icon, label, active, tone = 'brand' }) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex items-center justify-center w-11 h-11 rounded-xl border-2 transition-all duration-150 ${
        active
          ? `${ACTIVE_TONES[tone]} border-ink shadow-chip -translate-x-px -translate-y-px`
          : 'border-transparent text-muted hover:border-ink hover:bg-sun-soft hover:text-fg'
      }`}
    >
      <Icon name={icon} size={21} strokeWidth={2} />
      <RailTip>{label}</RailTip>
    </Link>
  );
}

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const { toast } = useToast();
  const [mounted, setMounted] = useState(false);
  const [activeRoom, setActiveRoom] = useState(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Poll for active room when logged in
  useEffect(() => {
    if (!mounted || !user) {
      setActiveRoom(null);
      return;
    }
    let isCurrent = true;
    const checkActiveRoom = async () => {
      try {
        const res = await roomsApi.getActive();
        if (isCurrent && res && res.hasActiveRoom) {
          setActiveRoom(res);
        } else if (isCurrent) {
          setActiveRoom(null);
        }
      } catch {
        if (isCurrent) setActiveRoom(null);
      }
    };
    checkActiveRoom();
    const interval = setInterval(checkActiveRoom, 15000);
    return () => {
      isCurrent = false;
      clearInterval(interval);
    };
  }, [mounted, user, pathname]);

  const handleLogout = async () => {
    await logout();
    toast({
      sticker: 'heart',
      tone: 'pink',
      title: pick(['See you soon!', 'Logged out. Miss you already!', 'Bye for now, coder!']),
      message: 'Your rooms will be right here when you come back.',
    });
    router.push('/login');
  };

  // Auth pages have their own full-screen layout; editors use the whole viewport.
  const isAuthPage = ['/login', '/register', '/verify-email', '/forgot-password'].includes(pathname);
  const isCodeEditorPage =
    (pathname.startsWith('/rooms/') && pathname !== '/rooms') ||
    (pathname.startsWith('/problems/') && pathname !== '/problems');

  // The dashboard and the editors draw their own clean icon rail
  const hasOwnRail = ['/', '/dashboard', '/problems', '/rooms', '/welcome'].includes(pathname) || pathname.startsWith('/admin');

  if (isAuthPage || isCodeEditorPage || hasOwnRail) {
    return null;
  }

  const navLinks = [
    { href: '/dashboard', label: 'Arena', icon: 'grid', tone: 'brand' },
    { href: '/problems', label: 'Practice problems', icon: 'code', tone: 'pink' },
  ];
  if (mounted && user && user.role === 'ROLE_ADMIN') {
    navLinks.push({ href: '/admin/problems', label: 'Problem lab (admin)', icon: 'shield', tone: 'mint' });
    navLinks.push({ href: '/admin/ai', label: 'AI question lab (admin)', icon: 'shield', tone: 'mint' });
  }

  const isActive = (href) =>
    href === '/dashboard' ? pathname === '/dashboard' || pathname === '/rooms' : pathname.startsWith(href);

  return (
    <aside className="w-[72px] shrink-0 h-full bg-surface border-r-2 border-ink flex flex-col items-center py-4">
      <Link href={user ? '/dashboard' : '/'} aria-label="ClashCode home" className="group relative mb-7 hover:-rotate-6 transition-transform">
        <LogoMark size={40} />
        <RailTip>ClashCode</RailTip>
      </Link>

      <nav className="flex flex-col items-center gap-3">
        {navLinks.map((link) => (
          <RailLink key={link.href} {...link} active={isActive(link.href)} />
        ))}
      </nav>

      {activeRoom && (
        <Link
          href={`/rooms/${activeRoom.roomCode || activeRoom.roomId}`}
          aria-label={`Resume room ${activeRoom.roomCode}`}
          className="group relative mt-5 flex items-center justify-center w-11 h-11 rounded-xl border-2 border-ink bg-mint text-fg shadow-chip retro-press"
        >
          <Icon name="bolt" size={20} strokeWidth={2.2} />
          <span className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-pink border-2 border-ink animate-blink" />
          <RailTip>Jump back into {activeRoom.roomCode}!</RailTip>
        </Link>
      )}

      <div className="mt-auto flex flex-col items-center gap-3">
        {!mounted || loading ? (
          <span className="w-9 h-9 rounded-full bg-surface-2 border-2 border-line animate-pulse" />
        ) : user ? (
          <>
            <span className="group relative">
              <Avatar name={user.username} size="lg" />
              {user.role === 'ROLE_ADMIN' && (
                <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-sun border-2 border-ink inline-flex items-center justify-center">
                  <Icon name="shield" size={11} strokeWidth={2.6} />
                </span>
              )}
              <RailTip>
                {user.username}
                {user.role === 'ROLE_ADMIN' ? ' · Admin' : ''}
              </RailTip>
            </span>
            <button
              onClick={handleLogout}
              aria-label="Log out"
              className="group relative flex items-center justify-center w-11 h-11 rounded-xl border-2 border-transparent text-muted hover:border-ink hover:bg-pink hover:text-white cursor-pointer transition-colors duration-150"
            >
              <Icon name="logout" size={20} strokeWidth={2} />
              <RailTip>Log out</RailTip>
            </button>
          </>
        ) : (
          <RailLink href="/login" icon="login" label="Sign in" active={false} />
        )}
      </div>
    </aside>
  );
}
