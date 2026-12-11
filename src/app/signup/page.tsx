'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { auth } from '@/lib/firebase';
import { createUserWithEmailAndPassword, deleteUser as deleteAuthUser, signOut } from 'firebase/auth';
import { createUser } from '@/lib/users';
import { Loader2 } from 'lucide-react';
import { AuthShell } from '@/components/auth-shell';

export default function SignupPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  const handleSignup = async () => {
    setIsLoading(true);
    if (password.length < 6) {
        toast({ title: 'Error', description: 'Password must be at least 6 characters long.', variant: 'destructive' });
        setIsLoading(false);
        return;
    }

    let createdAuthAccountUid: string | undefined;
    try {
      // 1. Create user in Firebase Authentication
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      createdAuthAccountUid = user.uid;

      // 2. Create user document in Firestore
      if (user) {
        await createUser(user.uid, name, email);
        await signOut(auth);
      }

      toast({ title: 'Success', description: 'Account created successfully! Please log in.' });
      router.push('/login');
    } catch (error: any) {
      // Roll back a newly-created Auth identity if its profile could not be written.
      if (createdAuthAccountUid && auth.currentUser?.uid === createdAuthAccountUid) {
        await deleteAuthUser(auth.currentUser).catch(async () => {
          await signOut(auth).catch(() => undefined);
        });
      }
      const message = error?.code === 'auth/email-already-in-use'
        ? 'An account already exists for this email. Try signing in instead.'
        : error?.code === 'auth/weak-password'
          ? 'Choose a stronger password and try again.'
          : 'We could not create your account. Check your connection or contact support.';
      toast({ title: 'Error', description: message, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell>
      <h1 className="text-[30px] font-semibold tracking-tight">Create an account</h1>
      <form className="mt-6 space-y-4" onSubmit={(event) => { event.preventDefault(); void handleSignup(); }}>
          <div className="space-y-2">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name" autoComplete="name" required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="John Doe"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email" autoComplete="email" required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="m@example.com"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password" autoComplete="new-password" required minLength={6}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button type="submit" className="nad-primary-button w-full h-12" disabled={isLoading || !name || !email || !password}>
            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Sign Up
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{' '}
            <Link href="/login" className="text-primary hover:underline">
              Log In
            </Link>
          </p>
      </form>
    </AuthShell>
  );
}
