import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session as SupabaseSession } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { detachPush, syncPush } from '@/lib/push';
import type { Profile } from '@/types/database';

interface AuthContextValue {
  session: SupabaseSession | null;
  profile: Profile | null;
  loading: boolean;
  isAdmin: boolean;
  /** Approved organizer: runs their own games in the console. */
  isOrganizer: boolean;
  /** Admin or organizer: may open the console. */
  isStaff: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SupabaseSession | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadProfile(uid: string) {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .maybeSingle();
    setProfile(data as Profile | null);
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) {
        loadProfile(data.session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
      if (sess) {
        (async () => {
          await loadProfile(sess.user.id);
          setLoading(false);
        })();
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => { if (userId) syncPush(userId); }, [userId]);

  async function refreshProfile() {
    if (session) await loadProfile(session.user.id);
  }

  async function signOut() {
    await detachPush(); // needs the session, so before signing out
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
  }

  const value: AuthContextValue = {
    session,
    profile,
    loading,
    isAdmin: profile?.role === 'admin',
    isOrganizer: profile?.role === 'organizer',
    isStaff: profile?.role === 'admin' || profile?.role === 'organizer',
    refreshProfile,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// DEV-ONLY design review: renders player pages for a sample profile without
// signing anyone in (no session, so every query runs as a signed-out viewer).
// Only imported by src/pages/dev, which production builds drop.
export function PreviewAuthProvider({ profile, children }: { profile: Profile; children: ReactNode }) {
  const value: AuthContextValue = {
    session: null, profile, loading: false, isAdmin: false, isOrganizer: false, isStaff: false,
    refreshProfile: async () => {}, signOut: async () => {},
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
