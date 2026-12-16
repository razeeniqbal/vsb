import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { supabase } from '@/lib/supabase';
import { Switch } from '@/components/Switch';

// Admins: host notices for every game. Saved on the account, so it also decides
// what shows under the bell (database: notify_session_host).
export function AllGamesToggle() {
  const { profile, refreshProfile } = useAuth();
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  if (!profile) return null;
  const on = profile.notify_all_games;

  async function toggle() {
    if (!profile) return;
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ notify_all_games: !on }).eq('id', profile.id);
    if (error) show("Couldn't save that. Try again.", 'error');
    else await refreshProfile();
    setBusy(false);
  }

  return (
    <div className="mt-6 flex items-start justify-between gap-6 border-t border-ink-700 pt-6">
      <div>
        <p id="all-games-label" className="font-semibold text-chalk">Every game, not only mine</p>
        <p className="mt-1 text-sm text-slate-300">Also tells you about games other people host. Applies to all your devices and the bell.</p>
      </div>
      <Switch on={on} labelledBy="all-games-label" onClick={toggle} disabled={busy} />
    </div>
  );
}
