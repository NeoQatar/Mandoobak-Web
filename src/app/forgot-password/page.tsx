'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { auth } from '@/lib/firebase';
import { sendPasswordResetEmail } from 'firebase/auth';
import { Loader2, ArrowLeft, AlertCircle, CheckCircle2, Mail } from 'lucide-react';

function resetErrorMessage(code?: string): string {
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Password reset is not enabled for this Firebase project. Contact your administrator.';
    default:
      return 'We could not send the reset email. Check the address and try again, or contact your administrator.';
  }
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const router = useRouter();

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    setErrorMessage('');

    if (!trimmed) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    setIsLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmed);

      setSentTo(trimmed);
      setSent(true);
    } catch (error: unknown) {
      const code =
        typeof error === 'object' &&
        error !== null &&
        'code' in error
          ? String((error as { code?: string }).code)
          : undefined;
      // Keep the response the same for unknown addresses so the form cannot be
      // used to discover which email addresses have accounts.
      if (code === 'auth/user-not-found') {
        setSentTo(trimmed);
        setSent(true);
        return;
      }
      setErrorMessage(resetErrorMessage(code));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = () => {
    setSent(false);
    setErrorMessage('');
  };

  return (
    <AuthShell>
      <header className="mb-7">
        <h1 className="text-[30px] font-semibold leading-tight tracking-tight">
          {sent ? 'Check your email' : 'Reset your password'}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {sent ? 'Follow the link in your reset email.' : 'Enter the email linked to your vendor or staff account.'}
        </p>
      </header>
          {!sent ? (
            <form onSubmit={handleReset} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="email" className="font-medium">
                  Email <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setErrorMessage('');
                  }}
                  required
                  autoComplete="email"
                  autoFocus
                  className="nad-auth-input h-12"
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <Button
                className="w-full h-12 text-base font-semibold nad-primary-button"
                type="submit"
                disabled={isLoading}
              >
                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {isLoading ? 'Checking account...' : 'Send Reset Link'}
              </Button>

              <div className="flex justify-center">
                <Link
                  href="/login"
                  className="text-sm font-bold text-primary hover:underline flex items-center gap-1"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to Sign In
                </Link>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              <div
                role="status"
                className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-900"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
                  <div className="space-y-2">
                    <p className="font-semibold">Reset email sent</p>
                    <p className="leading-relaxed">
                      We sent a password reset link to{' '}
                      <span className="font-medium break-all">{sentTo}</span>.
                    </p>
                    <ul className="list-disc pl-4 space-y-1 text-emerald-800/90">
                      <li>Check your inbox and spam/junk folder</li>
                      <li>The link expires after a short time</li>
                      <li>After resetting, use the new password on web and mobile</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-md border border-gray-200 bg-muted px-4 py-3 text-sm text-muted-foreground">
                <Mail className="h-4 w-4 shrink-0 text-primary" />
                <span>Didn’t get it? Wait a minute, then resend or try another email.</span>
              </div>

              <Button
                className="w-full h-12 text-base font-semibold nad-primary-button"
                onClick={() => router.push('/login')}
              >
                Back to Sign In
              </Button>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={handleResend}
                  className="text-sm font-bold text-primary hover:underline"
                >
                  Resend Email
                </button>
              </div>
            </div>
          )}
    </AuthShell>
  );
}
