'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { authApi } from '@/lib/api';
import { readPendingEmail, savePendingEmail, clearPendingEmail } from '@/lib/pendingEmail';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { AuthLayout, FormAlert } from '@/components/AuthLayout';
import CodeInput from '@/components/auth/CodeInput';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/fun/Toaster';

const RESEND_WAIT = 60;

/** Hides most of the address: alice@example.com → al***@example.com */
function maskEmail(email) {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  return `${name.slice(0, 2)}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
}

function VerifyEmailForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { verifyEmail } = useAuth();
  const { toast, celebrate } = useToast();

  const [email, setEmail] = useState('');
  const [editingEmail, setEditingEmail] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [wait, setWait] = useState(0);

  // Email comes from register/login via session storage; ask for it if missing
  useEffect(() => {
    const pending = readPendingEmail();
    setEmail(pending);
    setEditingEmail(!pending);
    // A code was just sent by register or login, so start the resend countdown
    if (pending && params.get('sent')) setWait(RESEND_WAIT);
  }, [params]);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const submit = async (value = code) => {
    if (value.length !== 6 || verifying) return;
    if (!email) {
      setError('Enter the email you signed up with.');
      return;
    }
    setVerifying(true);
    setError('');
    setInfo('');
    try {
      const me = await verifyEmail(email.trim(), value);
      clearPendingEmail();
      celebrate();
      toast({ sticker: 'party', tone: 'mint', title: 'Email verified!', message: 'Your account is ready. Pick your player look next.' });
      router.replace(me?.profileComplete ? '/dashboard' : '/welcome');
    } catch (err) {
      setError(err.message || 'That code didn’t work.');
      setCode('');
    } finally {
      setVerifying(false);
    }
  };

  const resend = async () => {
    if (!email || wait > 0 || resending) return;
    setResending(true);
    setError('');
    try {
      await authApi.resendVerification(email.trim());
      savePendingEmail(email.trim());
      setInfo(`A new code is on its way to ${maskEmail(email.trim())}. Check spam too.`);
      setWait(RESEND_WAIT);
      setEditingEmail(false);
    } catch (err) {
      if (err.status === 429) setWait(err.data?.retryAfterSeconds || RESEND_WAIT);
      setError(err.message || 'Could not send a new code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Check your inbox"
      subtitle={
        email && !editingEmail ? (
          <>
            We sent a 6-digit code to <span className="font-medium text-[#10131F]">{maskEmail(email)}</span>. Enter it below to verify your
            email.
          </>
        ) : (
          'Enter your email and the 6-digit code we sent you.'
        )
      }
      footer={
        <>
          Wrong account?{' '}
          <Link href="/login" className="font-medium text-[#0866FF] hover:underline underline-offset-4">
            Back to sign in
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {info && <FormAlert tone="success">{info}</FormAlert>}
        {error && <FormAlert>{error}</FormAlert>}

        {editingEmail && (
          <Input
            label="Email"
            icon="inbox"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-5"
        >
          <div className="space-y-2">
            <span className="block text-[14px] font-medium text-[#1E2130]">Verification code</span>
            <CodeInput value={code} onChange={setCode} onComplete={submit} disabled={verifying} invalid={Boolean(error)} autoFocus={!editingEmail} />
          </div>

          <Button type="submit" size="lg" disabled={verifying || code.length !== 6} className="w-full">
            {verifying ? 'Checking…' : (
              <>
                Verify email
                <Icon name="check" size={18} strokeWidth={2.4} />
              </>
            )}
          </Button>
        </form>

        <div className="flex items-center justify-between text-[14px]">
          <span className="text-[#6B7280]">Didn’t get it?</span>
          <button
            type="button"
            onClick={resend}
            disabled={!email || wait > 0 || resending}
            className="font-medium text-[#0866FF] hover:underline underline-offset-4 disabled:text-[#9AA0AE] disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
          >
            {resending ? 'Sending…' : wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
          </button>
        </div>
        {!editingEmail && email && (
          <button
            type="button"
            onClick={() => setEditingEmail(true)}
            className="text-[13.5px] text-[#6B7280] hover:text-[#10131F] underline-offset-4 hover:underline cursor-pointer"
          >
            Use a different email
          </button>
        )}
      </div>
    </AuthLayout>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-[13px] text-muted">Loading…</div>}>
      <VerifyEmailForm />
    </Suspense>
  );
}
