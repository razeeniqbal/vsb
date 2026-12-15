import { useCallback, useEffect, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useToast } from '@/context/ToastContext';
import { supabase } from './supabase';
import { localToday } from './adminSessions';
import { scopeBookings, useConsoleScope } from './consoleScope';
import { bookingDisplayName } from './format';

// Keeps the console up to date while it's open: checks for newly uploaded
// receipts every 20 seconds and when the window regains focus, and says who
// sent one. Upcoming games only, like the Messages page it points to.

const CHECK_EVERY = 20_000;

export interface WaitingReceipt {
  id: string;
  session_id: string;
  receipt_path: string;
  receipt_uploaded_at: string | null;
  is_guest: boolean;
  guest_name: string | null;
  session: { title: string };
  profile: { short_name: string | null; full_name: string } | null;
}

export interface ReceiptWatch {
  receipts: WaitingReceipt[];
  /** Changes after every successful check. */
  checkedAt: number;
  refresh: () => Promise<void>;
}

// A replaced receipt has a new upload time, so it counts as new.
const keyOf = (r: WaitingReceipt) => `${r.id}:${r.receipt_uploaded_at}`;

export function useReceiptWatch(): ReceiptWatch {
  const { ownerId } = useConsoleScope();
  const { show } = useToast();
  const [receipts, setReceipts] = useState<WaitingReceipt[]>([]);
  const [checkedAt, setCheckedAt] = useState(0);
  const seen = useRef<Set<string> | null>(null); // null until the first check
  const showRef = useRef(show);
  showRef.current = show;

  const refresh = useCallback(async () => {
    const query = supabase.from('bookings')
      .select('id, session_id, receipt_path, receipt_uploaded_at, is_guest, guest_name, session:sessions!inner(title, session_date, status, created_by), profile:profiles!bookings_user_id_fkey(short_name, full_name)')
      .eq('booking_status', 'Pending Payment').neq('payment_status', 'Paid').not('receipt_path', 'is', null)
      .gte('session.session_date', localToday()).neq('session.status', 'Cancelled')
      .order('receipt_uploaded_at', { ascending: true });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- builder type is too deep for scopeBookings
    const { data, error } = await scopeBookings(query as any, ownerId);
    if (error) return; // keep what we have and try again next time
    const rows = (data || []) as unknown as WaitingReceipt[];
    const before = seen.current;
    // One receipt can cover a player and their friend: announce it once, as the player's.
    const files = new Map<string, WaitingReceipt>();
    if (before) rows.filter((r) => !before.has(keyOf(r))).forEach((r) => { if (!r.is_guest || !files.has(r.receipt_path)) files.set(r.receipt_path, r); });
    const fresh = [...files.values()];
    seen.current = new Set([...(before ?? []), ...rows.map(keyOf)]);
    if (fresh.length === 1) showRef.current(`${bookingDisplayName(fresh[0], fresh[0].profile)} sent a receipt for ${fresh[0].session.title}`, 'info');
    else if (fresh.length > 1) showRef.current(`${fresh.length} new receipts to check`, 'info');
    setReceipts(rows);
    setCheckedAt(Date.now());
  }, [ownerId]);

  useEffect(() => {
    seen.current = null;
    refresh();
    const timer = window.setInterval(refresh, CHECK_EVERY);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [refresh]);

  return { receipts, checkedAt, refresh };
}

// For pages inside the console shell, which runs the one watcher.
export const useConsoleReceipts = () => useOutletContext<ReceiptWatch>();
