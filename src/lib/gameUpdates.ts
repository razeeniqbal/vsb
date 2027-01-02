import { supabase } from './supabase';

// "Updates from the host" on a game's page: messages the host sent to everyone
// in the game. The database decides who can read them (session_updates policies:
// players with a place, that game's organizer, admins), so others get none.
export interface GameUpdate {
  id: string;
  message: string;
  created_at: string;
}

// Newest first. Throws when it can't load, so the host's list can say so.
export async function fetchGameUpdates(sessionId: string): Promise<GameUpdate[]> {
  const { data, error } = await supabase.from('session_updates').select('id, message, created_at')
    .eq('session_id', sessionId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as GameUpdate[];
}

export async function postGameUpdate(sessionId: string, message: string): Promise<string | null> {
  const { error } = await supabase.from('session_updates').insert({ session_id: sessionId, message });
  return error?.message ?? null;
}

export async function removeGameUpdate(id: string): Promise<string | null> {
  const { error } = await supabase.from('session_updates').delete().eq('id', id);
  return error?.message ?? null;
}
