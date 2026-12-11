'use client';
import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { onAuthStateChanged, User as FirebaseUser, signOut } from 'firebase/auth';
import { auth, db } from '@/lib/firebase';
import { User } from '@/lib/types';
import { collection, query, where, onSnapshot, Timestamp } from 'firebase/firestore';
import { useRouter } from 'next/navigation';

interface AuthContextType {
  currentUser: FirebaseUser | null;
  dbUser: User | null;
  loading: boolean;
  authError: string | null;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const serializeUserDoc = (docSnap: any): User => {
  const data = docSnap.data();
  for (const key in data) {
    if (data[key] instanceof Timestamp) {
      data[key] = data[key].toDate().toISOString();
    }
  }
  return { id: docSnap.id, ...data } as User;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [dbUser, setDbUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    let profileTimeout: number | undefined;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      window.clearTimeout(profileTimeout);
      setAuthError(null);
      stopProfile?.();
      setDbUser(null);
      setCurrentUser(null);
      setLoading(Boolean(user) && window.location.pathname !== '/signup');
      if (!user) {
        setLoading(false);
        return;
      }
      const localEmulators = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true';
      const profileFailureMessage = localEmulators
        ? 'The local Firestore emulator is not responding. Start the Firebase emulators, then retry.'
        : 'NAD AuditX could not verify your account profile. Check your connection or contact your administrator.';
      profileTimeout = window.setTimeout(() => {
        if (auth.currentUser?.uid !== user.uid) return;
        setAuthError(profileFailureMessage);
        setLoading(false);
      }, 8000);
      const deny = (reason: string) => {
        if (auth.currentUser?.uid !== user.uid) return;
        window.clearTimeout(profileTimeout);
        setDbUser(null);
        setCurrentUser(null);
        setAuthError(reason);
        setLoading(false);
      };
      const ownProfile = query(collection(db, 'Users'), where('userid', '==', user.uid));
      stopProfile = onSnapshot(ownProfile, { includeMetadataChanges: true }, (snapshot) => {
        if (auth.currentUser?.uid !== user.uid) return;
        const profile = snapshot.docs.find(row => row.id === user.uid);
        if (!profile && snapshot.metadata.fromCache) return;
        if (!profile || (profile.data().status ?? 'Active') !== 'Active') {
          return deny('This account does not have an active NAD AuditX user profile. Contact your administrator.');
        }
        window.clearTimeout(profileTimeout);
        setAuthError(null);
        setDbUser(serializeUserDoc(profile));
        setCurrentUser(user);
        setLoading(false);
      }, (error) => {
        if (auth.currentUser?.uid !== user.uid) return;
        if (error.code === 'unavailable' || error.code === 'deadline-exceeded') {
          setAuthError(profileFailureMessage);
          setLoading(false);
          return;
        }
        deny('NAD AuditX could not verify your account permissions. Contact your administrator or retry.');
      });
    });
    return () => { window.clearTimeout(profileTimeout); unsubscribe(); stopProfile?.(); };
  }, []);

  const logout = async () => {
    await signOut(auth);
    router.push('/login');
  };

  const value = { currentUser, dbUser, loading, authError, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
