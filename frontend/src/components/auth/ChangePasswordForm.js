'use client';

import { useState } from 'react';
import { authApi } from '@/lib/api';
import Input from '@/components/ui/Input';
import { FormAlert } from '@/components/AuthLayout';
import { PasswordStrength, passwordProblem } from '@/components/auth/PasswordStrength';
import { Icon } from '@/components/ui/Icon';

/** Signed-in password change. Other sessions are signed out; this one stays signed in. */
export default function ChangePasswordForm({ onDone, onCancel }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const confirmError = confirm && password !== confirm ? 'These two don’t match yet' : '';

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const problem = passwordProblem(password);
    if (!current) return setError('Enter your current password.');
    if (problem) return setError(problem);
    if (password !== confirm) return setError('The new passwords don’t match.');
    setBusy(true);
    try {
      const res = await authApi.changePassword({ currentPassword: current, newPassword: password, confirmPassword: confirm });
      onDone?.(res?.message || 'Password changed.');
    } catch (err) {
      setError(err.message || 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <FormAlert>{error}</FormAlert>}
      <Input
        label="Current password"
        icon="key"
        type="password"
        autoComplete="current-password"
        required
        autoFocus
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        placeholder="Your current password"
      />
      <div className="space-y-1.5">
        <Input
          label="New password"
          icon="key"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="8+ characters, a letter and a number"
        />
        <PasswordStrength password={password} />
      </div>
      <Input
        label="Confirm new password"
        icon="key"
        type="password"
        autoComplete="new-password"
        required
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        placeholder="Repeat the new password"
        error={confirmError}
      />
      <div className="flex items-start gap-2 rounded-xl bg-[#F3F7FF] px-3.5 py-3 text-[13px] text-[#3F4452]">
        <Icon name="alert" size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-[#0866FF]" />
        You’ll stay signed in here. Every other device is signed out, and we’ll email you about the change.
      </div>
      <div className="flex items-center justify-end gap-3 pt-1">
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-11 px-5 rounded-xl text-[15px] font-medium text-[#5D6375] hover:bg-[#F6F7F9] cursor-pointer">
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={busy || Boolean(confirmError)}
          className="h-11 px-6 rounded-xl bg-[#0866FF] text-white text-[15px] font-semibold shadow-[0_6px_16px_rgba(8,102,255,0.28)] hover:bg-[#0657D9] disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer"
        >
          {busy ? 'Saving…' : 'Change password'}
        </button>
      </div>
    </form>
  );
}
