'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/api';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { AuthLayout, FormAlert } from '@/components/AuthLayout';
import CodeInput from '@/components/auth/CodeInput';
import { PasswordStrength, passwordProblem } from '@/components/auth/PasswordStrength';
import { Icon } from '@/components/ui/Icon';

const RESEND_WAIT = 60;

/** Step 1: ask for the email. Step 2: code + new password. */
export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const sendCode = async (e) => {
    e?.preventDefault();
    if (!email.trim() || busy || wait > 0) return;
    setBusy(true);
    setError('');
    try {
      await authApi.forgotPassword(email.trim());
      setInfo('If an account uses that email, a reset code is on its way. Check spam too.');
      setStep('reset');
      setWait(RESEND_WAIT);
    } catch (err) {
      if (err.status === 429) {
        setWait(err.data?.retryAfterSeconds || RESEND_WAIT);
        setStep('reset');
      }
      setError(err.message || 'Could not send the code.');
    } finally {
      setBusy(false);
    }
  };

  const confirmError = confirm && password !== confirm ? 'These two don’t match yet' : '';

  const reset = async (e) => {
    e.preventDefault();
    setError('');
    const problem = passwordProblem(password);
    if (code.length !== 6) return setError('Enter the 6-digit code from the email.');
    if (problem) return setError(problem);
    if (password !== confirm) return setError('The passwords don’t match.');
    setBusy(true);
    try {
      await authApi.resetPassword({ email: email.trim(), code, newPassword: password, confirmPassword: confirm });
      router.replace('/login?reset=1');
    } catch (err) {
      setError(err.message || 'Could not reset your password.');
      if (err.code === 'INVALID_CODE') setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={step === 'email' ? 'Forgot your password?' : 'Set a new password'}
      subtitle={
        step === 'email'
          ? 'No worries. Enter your account email and we’ll send you a 6-digit reset code.'
          : 'Enter the code from the email, then choose a new password. You’ll be signed out everywhere else.'
      }
      footer={
        <>
          Remembered it?{' '}
          <Link href="/login" className="font-medium text-[#0866FF] hover:underline underline-offset-4">
            Back to sign in
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {info && !error && <FormAlert tone="success">{info}</FormAlert>}
        {error && <FormAlert>{error}</FormAlert>}

        {step === 'email' ? (
          <form onSubmit={sendCode} className="space-y-4">
            <Input
              label="Email"
              icon="inbox"
              type="email"
              autoComplete="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Button type="submit" size="lg" disabled={busy || !email.trim()} className="w-full">
              {busy ? 'Sending…' : (
                <>
                  Send reset code
                  <Icon name="send" size={17} strokeWidth={2.2} />
                </>
              )}
            </Button>
          </form>
        ) : (
          <form onSubmit={reset} className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="block text-[14px] font-medium text-[#1E2130]">Reset code</span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setError('');
                    setInfo('');
                  }}
                  className="text-[13px] text-[#6B7280] hover:text-[#10131F] hover:underline underline-offset-4 cursor-pointer truncate max-w-[60%]"
                >
                  {email} · change
                </button>
              </div>
              <CodeInput value={code} onChange={setCode} disabled={busy} />
            </div>

            <div className="space-y-1.5">
              <Input
                label="New password"
                icon="key"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters, a letter and a number"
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

            <Button type="submit" size="lg" disabled={busy || Boolean(confirmError)} className="w-full">
              {busy ? 'Saving…' : 'Reset password'}
            </Button>

            <div className="flex items-center justify-between text-[14px]">
              <span className="text-[#6B7280]">No email?</span>
              <button
                type="button"
                onClick={sendCode}
                disabled={wait > 0 || busy}
                className="font-medium text-[#0866FF] hover:underline underline-offset-4 disabled:text-[#9AA0AE] disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
              >
                {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
