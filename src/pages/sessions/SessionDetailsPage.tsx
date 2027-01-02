import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { fetchCourtRoster, fetchWaitlistRoster, type CourtPlayer, type SessionWithCount, type WaitlistPlayer } from '@/lib/sessions';
import { fetchGameUpdates, type GameUpdate } from '@/lib/gameUpdates';
import { fetchClubSettings } from '@/lib/settings';
import { useToast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';
import { SessionSkeleton } from '@/components/vsb/Skeletons';
import { SessionDetailsView } from '@/components/vsb/SessionDetailsView';
import type { ClubSettings, WaitingListEntry } from '@/types/database';
import { sessionCodeRange } from '@/lib/site';

// Data + behaviour for a session page. Presentation lives in SessionDetailsView.
export default function SessionDetailsPage() {
  const { t } = useTranslation();
  // /g/:code (short link) or /sessions/:id (older links)
  const { id: longId, code } = useParams<{ id: string; code: string }>();
  const navigate = useNavigate();
  const { show } = useToast();
  const { profile } = useAuth();
  const [session, setSession] = useState<SessionWithCount | null>(null);
  const [loading, setLoading] = useState(true);
  const [myWaitlistEntry, setMyWaitlistEntry] = useState<WaitingListEntry | null>(null);
  const [settings, setSettings] = useState<ClubSettings | null>(null);
  const [players, setPlayers] = useState<CourtPlayer[]>([]);
  const [waiting, setWaiting] = useState<WaitlistPlayer[]>([]);
  const [updates, setUpdates] = useState<GameUpdate[]>([]);
  const [needsPasskey, setNeedsPasskey] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    fetchClubSettings().then(setSettings);
    if (!(longId || code) || !profile) return;
    (async () => {
      const range = code ? sessionCodeRange(code) : null;
      const query = supabase.from('sessions').select('*');
      // maybeSingle() errors if two games ever share a code, so we never show the wrong one.
      const { data, error } = code && !range
        ? { data: null, error: null }
        : await (range ? query.gte('id', range[0]).lte('id', range[1]) : query.eq('id', longId!)).maybeSingle();
      if (error || !data) {
        show(t('sessionDetails.sessionNotFound'), 'error');
        navigate('/sessions');
        return;
      }
      const id: string = data.id;
      const { data: count } = await supabase.rpc('confirmed_booking_count', { p_session_id: id });
      setSession({ ...data, confirmed_count: (count as number) || 0 } as SessionWithCount);
      setPlayers(await fetchCourtRoster(id));
      setWaiting(await fetchWaitlistRoster(id));
      const { data: requiresPasskey } = await supabase.rpc('session_requires_passkey', { p_session_id: id });
      setNeedsPasskey(!!requiresPasskey);
      // Was this player already waitlisted for this session? The old version only
      // tracked this in local state after a fresh join click, so returning to the page
      // never showed up here.
      const { data: waitlistEntry } = await supabase
        .from('waiting_list')
        .select('*')
        .eq('session_id', id)
        .eq('user_id', profile.id)
        .eq('status', 'Waiting')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setMyWaitlistEntry(waitlistEntry as WaitingListEntry | null);
      setLoading(false);
    })();
    // reload only when the session id or profile changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [longId, code, profile]);

  // Also when coming back to the app, so a phone left on this page shows the latest.
  const sessionId = session?.id;
  useEffect(() => {
    if (!sessionId) return;
    let current = true;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      fetchGameUpdates(sessionId).then((u) => { if (current) setUpdates(u); }).catch(() => { /* the page works without them */ });
    };
    load();
    document.addEventListener('visibilitychange', load);
    return () => { current = false; document.removeEventListener('visibilitychange', load); };
  }, [sessionId]);

  async function handleJoinWaitlist() {
    if (!session) return;
    const { data: existing } = await supabase
      .from('waiting_list')
      .select('id')
      .eq('session_id', session.id)
      .eq('user_id', (await supabase.auth.getUser()).data.user?.id)
      .eq('status', 'Waiting')
      .maybeSingle();
    if (existing) {
      show(t('sessionDetails.alreadyOnWaitlist'), 'info');
      return;
    }
    const { count } = await supabase
      .from('waiting_list')
      .select('id', { count: 'exact', head: true })
      .eq('session_id', session.id)
      .eq('status', 'Waiting');
    const { data: inserted, error } = await supabase.from('waiting_list').insert({
      session_id: session.id,
      queue_position: (count || 0) + 1,
      status: 'Waiting',
    }).select().maybeSingle();
    if (error) {
      show(error.message, 'error');
      return;
    }
    setMyWaitlistEntry(inserted as WaitingListEntry);
    setWaiting(await fetchWaitlistRoster(session.id));
    show(t('sessionDetails.addedToWaitlist'), 'success');
  }

  if (loading || !session) {
    return <SessionSkeleton />;
  }

  return (
    <SessionDetailsView
      session={session}
      players={players}
      waiting={waiting}
      updates={updates}
      settings={settings}
      needsPasskey={needsPasskey}
      unlocked={unlocked}
      onUnlocked={() => setUnlocked(true)}
      onWaitlist={myWaitlistEntry?.status === 'Waiting'}
      onBook={() => navigate(`/checkout/${session.id}`, { state: { passkeyVerified: true } })}
      onJoinWaitlist={handleJoinWaitlist}
    />
  );
}
