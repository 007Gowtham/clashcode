'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { Modal } from '@/components/ui/Modal';
import ProfileEditor from '@/components/arena/ProfileEditor';
import ChangePasswordForm from '@/components/auth/ChangePasswordForm';
import { useToast } from '@/components/fun/Toaster';

/**
 * Avatar button in the top bar; opens a profile card in the reference image's style
 * (big avatar with a blue ring, name, online status, account details).
 */
export default function ProfileMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const { toast } = useToast();
  if (!user) return null;
  const shownName = user.displayName || user.nickname || user.username;

  const isAdmin = user.role === 'ROLE_ADMIN';
  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Your profile"
        aria-expanded={open}
        className="relative block rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF]/40"
      >
        <Avatar name={shownName} avatar={user.avatarKey} size="md" plain className="ring-2 ring-white" />
        <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-[#22C55E] ring-2 ring-white" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-12 z-40 w-[280px] overflow-hidden rounded-2xl border border-[#E6EAF0] bg-white px-6 pt-6 pb-5 shadow-[0_20px_48px_rgba(16,19,31,0.14)]">
            {/* Banner background behind the avatar */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[92px] bg-gradient-to-br from-[#DBE7FF] via-[#EDE9FE] to-[#FCE7F3]">
              <span className="absolute -right-6 -top-8 w-28 h-28 rounded-full bg-white/45" />
              <span className="absolute left-6 top-10 w-14 h-14 rounded-full bg-white/35" />
            </div>
            <div className="relative flex flex-col items-center text-center">
              {/* Avatar with a partial blue ring, like the reference profile card */}
              <span className="relative inline-flex items-center justify-center w-[92px] h-[92px] rounded-full bg-white shadow-[0_8px_22px_rgba(8,102,255,0.18)]">
                <svg width="92" height="92" viewBox="0 0 92 92" className="absolute inset-0 -rotate-90" aria-hidden="true">
                  <circle cx="46" cy="46" r="43" fill="none" stroke="#EEF1F5" strokeWidth="4" />
                  <circle cx="46" cy="46" r="43" fill="none" stroke="#0866FF" strokeWidth="4" strokeLinecap="round" strokeDasharray="200 270" />
                </svg>
                <Avatar name={shownName} avatar={user.avatarKey} size="xl" plain className="!w-[72px] !h-[72px] !text-[26px]" />
              </span>
              <div className="mt-3 font-heading text-[19px] font-bold tracking-[-0.015em] text-[#10131F] truncate max-w-full">{shownName}</div>
              <div className="text-[13px] text-[#9AA0AE]">@{user.username}</div>
              <div className="mt-0.5 inline-flex items-center gap-1.5 text-[13px] text-[#6B7280]">
                <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                online
              </div>
              {isAdmin && (
                <span className="mt-2 h-5 px-1.5 inline-flex items-center rounded bg-[#FDEDEF] text-[#EC4B67] text-[11px] font-medium uppercase">Admin</span>
              )}
            </div>

            <dl className="mt-5 space-y-2 text-[13.5px] border-t border-[#EEF1F5] pt-4">
              <div className="flex justify-between gap-3">
                <dt className="text-[#9AA0AE]">Email</dt>
                <dd className="text-[#3F4452] truncate">{user.email}</dd>
              </div>
              {memberSince && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#9AA0AE]">Playing since</dt>
                  <dd className="text-[#3F4452]">{memberSince}</dd>
                </div>
              )}
            </dl>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setEditing(true);
              }}
              className="mt-4 w-full h-9 inline-flex items-center justify-center gap-2 rounded-md bg-[#0866FF] text-[14px] font-medium text-white hover:bg-[#0657D9] cursor-pointer"
            >
              <Icon name="user" size={15} strokeWidth={1.8} />
              Edit profile
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setChangingPassword(true);
              }}
              className="mt-2 w-full h-9 inline-flex items-center justify-center gap-2 rounded-md border border-[#E4E7EC] text-[14px] font-medium text-[#3F4452] hover:bg-[#F6F7F9] cursor-pointer"
            >
              <Icon name="key" size={15} strokeWidth={1.8} />
              Change password
            </button>
            <button
              type="button"
              onClick={async () => {
                setOpen(false);
                await logout();
                router.replace('/login');
              }}
              className="mt-2 w-full h-9 inline-flex items-center justify-center gap-2 rounded-md border border-[#E4E7EC] text-[14px] font-medium text-[#3F4452] hover:bg-[#F6F7F9] cursor-pointer"
            >
              <Icon name="logout" size={15} strokeWidth={1.8} />
              Sign out
            </button>
          </div>
        </>
      )}

      <Modal
        isOpen={changingPassword}
        onClose={() => setChangingPassword(false)}
        title="Change password"
        description="Use at least 8 characters with a letter and a number."
        maxWidth="max-w-[480px]"
      >
        <ChangePasswordForm
          onCancel={() => setChangingPassword(false)}
          onDone={(message) => {
            setChangingPassword(false);
            toast({ sticker: 'star', tone: 'mint', title: 'Password changed', message });
          }}
        />
      </Modal>

      <Modal isOpen={editing} onClose={() => setEditing(false)} title="Edit profile" description="Your avatar and nickname are shown to every player." maxWidth="max-w-[560px]">
        <ProfileEditor submitLabel="Save changes" onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />
      </Modal>
    </div>
  );
}
