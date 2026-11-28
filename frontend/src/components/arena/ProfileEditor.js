'use client';

import { useState } from 'react';
import { profileApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import GameAvatar, { GAME_AVATARS } from '@/components/ui/GameAvatar';
import { Icon } from '@/components/ui/Icon';

const NICK_RE = /^[A-Za-z0-9 _.\-]{3,20}$/;
const MAX = 20;

/**
 * Avatar + nickname picker. Used on /welcome (first time) and in the dashboard "Edit profile" pop-up.
 * onSaved(profile) runs after a successful save (user data is refreshed first); onCancel shows a Cancel button.
 */
export default function ProfileEditor({ onSaved, onCancel, submitLabel = 'Save profile' }) {
  const { user, refreshUser } = useAuth();
  const [avatar, setAvatar] = useState(GAME_AVATARS.some((a) => a.key === user?.avatarKey) ? user.avatarKey : GAME_AVATARS[0].key);
  const [nickname, setNickname] = useState(user?.nickname || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const cleaned = nickname.trim().replace(/\s+/g, ' ');
  const nicknameChanged = cleaned !== (user?.nickname || '');
  const lockedUntil = user?.nicknameChangeableAt ? new Date(user.nicknameChangeableAt) : null;
  const nicknameLocked = Boolean(user?.nickname && lockedUntil && lockedUntil > new Date());
  const valid = NICK_RE.test(cleaned);
  const nothingChanged = Boolean(user?.avatarKey) && avatar === user.avatarKey && !nicknameChanged;
  const chosen = GAME_AVATARS.find((a) => a.key === avatar);

  const save = async (e) => {
    e.preventDefault();
    if (!valid) {
      setError('Nickname must be 3–20 characters: letters, numbers, spaces, dot, dash or underscore.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = { avatarKey: avatar };
      if (nicknameChanged) body.nickname = cleaned;
      const profile = await profileApi.update(body);
      await refreshUser();
      onSaved?.(profile);
    } catch (err) {
      setError(err.data?.message || err.message || 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-7">
      {/* Hero preview */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#EEF4FF] via-[#F5F3FF] to-[#FDF2F8] px-6 py-6 flex items-center gap-5">
        <span className="pointer-events-none absolute -right-10 -top-12 w-44 h-44 rounded-full bg-white/50" />
        <span className="pointer-events-none absolute right-16 -bottom-14 w-32 h-32 rounded-full bg-white/40" />
        <span className="relative shrink-0 rounded-full p-[3px] bg-gradient-to-br from-[#0866FF] via-[#8B5CF6] to-[#EC4899] shadow-[0_10px_30px_rgba(8,102,255,0.28)]">
          <span className="block rounded-full bg-white p-[3px]">
            <GameAvatar key={avatar} avatar={avatar} size={92} className="block" />
          </span>
        </span>
        <div className="relative min-w-0">
          <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-[#6366F1]">{chosen?.label}</div>
          <div className="mt-1 font-heading text-[26px] leading-tight font-extrabold tracking-[-0.025em] text-[#0B0D14] truncate">
            {cleaned || <span className="text-[#B4B8C1]">Your nickname</span>}
          </div>
          <div className="mt-1 inline-flex items-center gap-1.5 text-[13.5px] text-[#6B7280]">
            <span className="w-2 h-2 rounded-full bg-[#22C55E]" />@{user?.username || 'player'}
          </div>
        </div>
      </div>

      {/* Avatar grid */}
      <section>
        <div className="flex items-baseline justify-between mb-4">
          <h3 className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">Choose your avatar</h3>
          <span className="text-[12.5px] text-[#B4B8C1]">{GAME_AVATARS.length} characters</span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-x-3 gap-y-5" role="radiogroup" aria-label="Avatar">
          {GAME_AVATARS.map((a) => {
            const selected = a.key === avatar;
            return (
              <button
                key={a.key}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={a.label}
                onClick={() => setAvatar(a.key)}
                className="group flex flex-col items-center gap-2 cursor-pointer focus-visible:outline-none"
              >
                <span
                  className={`relative rounded-full p-[3px] transition-all duration-200 ${
                    selected
                      ? 'bg-[#0866FF] scale-105 shadow-[0_8px_22px_rgba(8,102,255,0.30)]'
                      : 'bg-transparent group-hover:-translate-y-1 group-hover:shadow-[0_8px_18px_rgba(16,19,31,0.12)] group-focus-visible:bg-[#0866FF]/40'
                  }`}
                >
                  <span className="block rounded-full bg-white p-[2px]">
                    <GameAvatar avatar={a.key} size={64} className="block" />
                  </span>
                  {selected && (
                    <span className="absolute -right-0.5 -bottom-0.5 w-6 h-6 rounded-full bg-[#0866FF] text-white ring-[3px] ring-white inline-flex items-center justify-center">
                      <Icon name="check" size={12} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className={`text-[12.5px] leading-tight text-center transition-colors ${selected ? 'font-semibold text-[#0866FF]' : 'font-medium text-[#5D6375] group-hover:text-[#10131F]'}`}>
                  {a.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Nickname */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor="nickname" className="font-heading text-[11.5px] font-bold tracking-[0.09em] uppercase text-[#8A909E]">
            Nickname
          </label>
          <span className={`text-[12.5px] tabular-nums ${cleaned.length > MAX ? 'text-[#EC4B67]' : 'text-[#B4B8C1]'}`}>
            {cleaned.length}/{MAX}
          </span>
        </div>
        <div
          className={`h-12 rounded-xl border bg-white flex items-center gap-2.5 px-3.5 transition-[border-color,box-shadow] ${
            nicknameLocked ? 'border-[#EEF1F5] bg-[#F9FAFB]' : 'border-[#E4E7EC] focus-within:border-[#0866FF] focus-within:shadow-[0_0_0_4px_rgba(8,102,255,0.10)]'
          }`}
        >
          <Icon name={nicknameLocked ? 'key' : 'user'} size={17} strokeWidth={1.7} className="text-[#A3A7B1] shrink-0" />
          <input
            id="nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={MAX}
            disabled={nicknameLocked}
            autoComplete="off"
            placeholder="How other players will see you"
            className="flex-1 min-w-0 bg-transparent outline-none text-[15.5px] font-medium text-[#10131F] placeholder:font-normal placeholder:text-[#A3A7B1] disabled:text-[#9AA0AE]"
          />
          {valid && !nicknameLocked && <Icon name="check" size={16} strokeWidth={2.4} className="text-[#22B39B] shrink-0" />}
        </div>
        <p className="text-[13px] text-[#9AA0AE]">
          {nicknameLocked
            ? `Locked until ${lockedUntil.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}. You can still change your avatar.`
            : user?.nickname
              ? 'Letters, numbers, spaces, dot, dash or underscore. After a change it locks for 30 days.'
              : `Letters, numbers, spaces, dot, dash or underscore. Your username stays @${user?.username || ''}.`}
        </p>
      </section>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-[#F8DCE1] bg-[#FDF6F7] px-3.5 py-3 text-[13.5px] text-[#B4344C]">
          <Icon name="alert" size={16} strokeWidth={2} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      {/* Actions */}
      <div className={`flex items-center gap-3 ${onCancel ? 'justify-end' : ''}`}>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-11 px-5 rounded-xl text-[15px] font-medium text-[#5D6375] hover:bg-[#F6F7F9] cursor-pointer"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={saving || !valid || nothingChanged}
          className={`h-11 px-6 rounded-xl bg-[#0866FF] text-white text-[15px] font-semibold shadow-[0_6px_16px_rgba(8,102,255,0.28)] hover:bg-[#0657D9] disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-2 ${
            onCancel ? '' : 'w-full'
          }`}
        >
          {saving ? 'Saving…' : submitLabel}
          {!saving && !onCancel && <Icon name="arrowRight" size={16} strokeWidth={2.2} />}
        </button>
      </div>
    </form>
  );
}
