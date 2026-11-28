'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { AuthLayout, FormAlert } from '@/components/AuthLayout';
import { Icon } from '@/components/ui/Icon';
import { useToast } from '@/components/fun/Toaster';
import { PasswordStrength, passwordProblem } from '@/components/auth/PasswordStrength';
import { savePendingEmail } from '@/lib/pendingEmail';

const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const { toast } = useToast();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const usernameError =
    username && !USERNAME_PATTERN.test(username) ? 'Only letters, numbers, dots, dashes and underscores, please' : '';
  const confirmError =
    confirmPassword && password !== confirmPassword ? 'These two don’t match yet' : '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }

    if (password !== confirmPassword) {
      setError('The passwords don’t match. Give it another go!');
      return;
    }

    setLoading(true);

    try {
      const created = await register(username.trim(), email.trim(), password, confirmPassword);
      savePendingEmail(created?.email || email.trim().toLowerCase());
      toast({
        sticker: 'party',
        tone: 'mint',
        title: `Almost there, ${username.trim()}!`,
        message: 'We emailed you a 6-digit code. Enter it to activate your account.',
      });
      router.push('/verify-email?sent=1');
    } catch (err) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Join the party!"
      subtitle="Make your player card and start coding battles with your friends."
      sticker="party"
      footer={
        <>
          Already a player?{' '}
          <Link href="/login" className="font-medium text-[#0866FF] hover:underline underline-offset-4">
            Sign in here
          </Link>
        </>
      }
    >
      <div className="space-y-4">
        {error && <FormAlert>{error}</FormAlert>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Username"
            icon="user"
            type="text"
            autoComplete="username"
            required
            autoFocus
            minLength={3}
            maxLength={30}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="coder_alice"
            error={usernameError}
            hint="3–30 characters. This is the name your friends will fear."
          />

          <Input
            label="Email"
            icon="inbox"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />

          <div className="space-y-1.5">
            <Input
              label="Password"
              icon="key"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="8+ characters, a letter and a number"
            />
            <PasswordStrength password={password} />
          </div>

          <Input
            label="Confirm password"
            icon="key"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repeat your password"
            error={confirmError}
          />

          <Button
            type="submit"
            size="lg"
            disabled={loading || Boolean(usernameError) || Boolean(confirmError)}
            className="w-full"
          >
            {loading ? 'Printing your player card…' : (
              <>
                Create my player card
                <Icon name="arrowRight" size={18} strokeWidth={2.4} />
              </>
            )}
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
