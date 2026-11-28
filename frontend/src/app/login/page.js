'use client';

import { useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { AuthLayout, FormAlert } from '@/components/AuthLayout';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/fun/Toaster';
import { pick, fill, GREETINGS } from '@/lib/funCopy';
import { savePendingEmail } from '@/lib/pendingEmail';

// Only allow same-site relative paths, so ?redirect= can't send users to another site.
function safeRedirect(value) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/dashboard';
  }
  return value;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const registered = searchParams.get('registered');
  const expired = searchParams.get('expired');
  const wasReset = searchParams.get('reset');
  const redirect = safeRedirect(searchParams.get('redirect'));

  const { login } = useAuth();
  const { toast } = useToast();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const me = await login(identifier, password);
      toast({
        sticker: pick(['fire', 'bolt', 'rocket']),
        tone: 'brand',
        title: fill(pick(GREETINGS), { name: me?.username || 'coder' }),
        message: 'You’re in. Go find a room and start a clash!',
      });
      router.push(redirect);
    } catch (err) {
      if (err.code === 'EMAIL_NOT_VERIFIED' && err.data?.email) {
        // Correct password, email not verified yet: a fresh code was sent, go enter it
        savePendingEmail(err.data.email);
        router.push('/verify-email?sent=1');
        return;
      }
      setError(
        err.status === 401
          ? 'Hmm, that username/email and password combo didn’t work. Try again?'
          : err.message || 'Something went wrong while logging in.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back, legend!"
      subtitle="Your friends are already warming up. Hop back in."
      sticker="bolt"
      footer={
        <>
          First time here?{' '}
          <Link href="/register" className="font-medium text-[#0866FF] hover:underline underline-offset-4">
            Grab your player card
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {registered && <FormAlert tone="success">Player card created! Sign in to start clashing.</FormAlert>}
        {wasReset && <FormAlert tone="success">Password updated. Sign in with your new password.</FormAlert>}
        {expired && !registered && <FormAlert tone="info">Your session took a nap. Sign in again to continue.</FormAlert>}
        {error && <FormAlert>{error}</FormAlert>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Username or email"
            icon="user"
            type="text"
            autoComplete="username"
            required
            autoFocus
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="coder or you@example.com"
          />

          <Input
            label="Password"
            icon="key"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your secret spell"
          />
          <div className="-mt-1 flex justify-end">
            <Link href="/forgot-password" className="text-[13.5px] font-medium text-[#0866FF] hover:underline underline-offset-4">
              Forgot password?
            </Link>
          </div>

          <Button type="submit" size="lg" disabled={loading} className="w-full">
            {loading ? 'Unlocking the arena…' : (
              <>
                Let’s go!
                <Icon name="arrowRight" size={18} strokeWidth={2.4} />
              </>
            )}
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-[13px] text-muted">Warming up the hamsters…</div>}>
      <LoginForm />
    </Suspense>
  );
}
