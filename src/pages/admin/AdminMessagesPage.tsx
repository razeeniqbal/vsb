import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, Copy, MessageCircle, Send, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { amountDue, type AdminBooking } from '@/lib/adminBookings';
import { fetchAdminSessions, localToday, type AdminSession } from '@/lib/adminSessions';
import { scopeBookings, useConsoleScope } from '@/lib/consoleScope';
import { bookingDisplayName, formatDateShort, formatDateTime, formatPrice, formatTime } from '@/lib/format';
import {
  fetchGameBookings, needsReview, owesPayment, sendGameMessage, sendPaymentReminder,
  slotOpenText, slotsLeftText, uniqueBookers, whatsappReminder,
} from '@/lib/hostMessages';
import { fetchGameUpdates, postGameUpdate, removeGameUpdate, type GameUpdate } from '@/lib/gameUpdates';
import { useConsoleReceipts } from '@/lib/receiptWatch';
import { buildRosterMessage, fetchSessionRoster } from '@/lib/sessions';
import { supabase } from '@/lib/supabase';
import { AdminPageHeader, SectionTitle } from '@/components/admin/AdminUI';
import { BookingDetailSheet } from '@/components/admin/BookingDetailSheet';
import { AllGamesToggle } from '@/components/admin/AllGamesToggle';
import { ReceiptPreview } from '@/components/admin/ReceiptPreview';
import { PushToggle } from '@/components/PushToggle';
import { Spinner } from '@/components/LoadingScreen';

// Messages: run one game's communication from the web. Receipts to check, who
// to chase, text for the group chat, and a message to the players.

type GroupText = 'open' | 'left' | 'list';
const GROUP_LABEL: Record<GroupText, string> = { open: 'Slot open', left: 'Slots left', list: 'Player list' };

type Audience = 'all' | 'unpaid' | 'confirmed';
const AUDIENCE_LABEL: Record<Audience, string> = { all: 'Everyone in this game', unpaid: 'Not confirmed yet', confirmed: 'Confirmed players' };
const MAX_MESSAGE = 500;

const amountText = (b: AdminBooking) => (amountDue(b) > 0 ? formatPrice(amountDue(b)) : 'Price TBC');

const receiptNote = (n: number) => (n > 0 ? ` (${n} ${n === 1 ? 'receipt' : 'receipts'})` : '');

export default function AdminMessagesPage() {
  const scope = useConsoleScope();
  const { profile } = useAuth();
  const { receipts, checkedAt, refresh } = useConsoleReceipts();
  const { show } = useToast();
  const [params, setParams] = useSearchParams();
  const [allSessions, setAllSessions] = useState<AdminSession[] | null>(null);
  const [bookings, setBookings] = useState<AdminBooking[] | null>(null);
  const [roster, setRoster] = useState('');
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<AdminBooking | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reminded, setReminded] = useState<Set<string>>(new Set());
  const [groupText, setGroupText] = useState<GroupText>('open');
  const [draft, setDraft] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [updates, setUpdates] = useState<GameUpdate[]>([]);
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminSessions(scope.ownerId).then(setAllSessions);
  }, [scope.ownerId]);

  // Upcoming games, plus the one a notification asked for even if it's over.
  const gameId = params.get('game');
  const sessions = allSessions?.filter((s) => s.id === gameId || (s.session_date >= localToday() && s.status !== 'Cancelled'));
  const session = sessions?.find((s) => s.id === gameId) ?? sessions?.[0];
  const sessionId = session?.id;
  const currentId = useRef(sessionId);
  currentId.current = sessionId;
  const edited = useRef(false); // group text changed by hand

  // quiet: a background refresh, which leaves the page alone if it fails
  const load = useCallback(async (quiet = false) => {
    if (!session) return;
    if (!quiet) setFailed(false);
    try {
      const [rows, players] = await Promise.all([fetchGameBookings(session.id), fetchSessionRoster(session.id)]);
      if (currentId.current !== session.id) return; // switched game meanwhile
      setBookings(rows);
      setRoster(buildRosterMessage(session, players));
    } catch {
      if (!quiet && currentId.current === session.id) setFailed(true);
    }
  }, [session]);

  useEffect(() => { setBookings(null); setRoster(''); setMessage(''); setConfirming(false); edited.current = false; load(); }, [load]);
  // Every time the console checks for receipts, bring this game up to date too.
  useEffect(() => { if (checkedAt) load(true); }, [checkedAt, load]);

  // Opened from a "Receipt to check" notification: go straight to that receipt,
  // whatever has happened to the game or the booking since.
  const receiptId = params.get('receipt');
  useEffect(() => {
    if (!receiptId) return;
    let current = true;
    scopeBookings(supabase.from('bookings').select(scope.bookingSelect).eq('id', receiptId), scope.ownerId).maybeSingle()
      .then(({ data }: { data: unknown }) => {
        if (!current) return;
        if (data) setSelected(data as AdminBooking);
        else show("Couldn't open that receipt. Look for it in the list.", 'error');
        setParams(gameId ? { game: gameId } : {}, { replace: true });
      });
    return () => { current = false; };
  }, [receiptId, gameId, scope.bookingSelect, scope.ownerId, setParams, show]);

  // What the game's page shows now. Apart from the bookings, so a failure here
  // never hides the receipts.
  const loadUpdates = useCallback(async () => {
    if (!sessionId) return;
    try {
      const rows = await fetchGameUpdates(sessionId);
      if (currentId.current === sessionId) setUpdates(rows);
    } catch { /* keep what is shown */ }
  }, [sessionId]);
  useEffect(() => { setUpdates([]); setRemoving(null); loadUpdates(); }, [loadUpdates]);

  const taken = bookings?.length ?? 0;
  useEffect(() => {
    if (!session || edited.current) return; // don't overwrite the host's own edits
    setDraft(groupText === 'open' ? slotOpenText(session) : groupText === 'left' ? slotsLeftText(session, taken) : roster);
  }, [session, groupText, taken, roster]);

  async function remind(b: AdminBooking) {
    setBusy(b.id);
    const err = await sendPaymentReminder(b);
    setBusy(null);
    if (err) { show(err, 'error'); return; }
    setReminded((prev) => new Set(prev).add(b.id));
    show('Reminder sent to their notifications', 'success');
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft);
      show('Copied', 'success');
    } catch {
      show("Couldn't copy. Select the text and copy it yourself.", 'error');
    }
  }

  if (!sessions) return <div className="flex min-h-[60vh] items-center justify-center"><Spinner className="h-8 w-8 text-vsb-500" /></div>;

  const header = <AdminPageHeader meta={scope.isOrganizer ? 'My games' : 'Operations'} title="Messages" subtitle="Check receipts, chase payments and message players, one game at a time." />;
  const phone = (
    <div className="mt-12 max-w-2xl">
      <PushToggle host>
        {(toggle) => (
          <section aria-labelledby="push-heading">
            <SectionTitle id="push-heading">Phone notifications</SectionTitle>
            {toggle}
          </section>
        )}
      </PushToggle>
      {/* Also decides what shows under the bell, so not only where push works. */}
      {profile?.role === 'admin' && <AllGamesToggle />}
    </div>
  );
  if (!session) return <div className="adm-page">{header}<p className="py-12 text-slate-400">No upcoming games. Create one to message its players.</p>{phone}</div>;

  const review = (bookings ?? []).filter(needsReview);
  const unpaid = (bookings ?? []).filter(owesPayment);
  const group = (bookings ?? []).filter((b) => audience === 'all' || (audience === 'unpaid') === (b.booking_status === 'Pending Payment'));
  const recipients = uniqueBookers(group, profile?.id);
  const people = `${recipients.length} ${recipients.length === 1 ? 'person' : 'people'}`;

  async function sendMessage() {
    if (!session) return;
    setBusy('message');
    const err = await sendGameMessage(session, recipients, message.trim());
    // Only what everyone may read goes on the page; "not confirmed yet" stays private.
    const pageErr = !err && audience === 'all' ? await postGameUpdate(session.id, message.trim()) : null;
    setBusy(null);
    setConfirming(false);
    if (err) { show(err, 'error'); return; }
    if (pageErr) show(`Sent to ${people}, but it couldn't be added to the game's page.`, 'error');
    else show(`Sent to ${people}`, 'success');
    setMessage('');
    loadUpdates();
  }

  async function removeUpdate(id: string) {
    setBusy(id);
    const err = await removeGameUpdate(id);
    setBusy(null);
    setRemoving(null);
    if (err) { show(err, 'error'); return; }
    show("Removed from the game's page", 'success');
    loadUpdates();
  }

  return (
    <div className="adm-page max-w-5xl">
      {header}

      <label htmlFor="msg-game" className="mb-1.5 block text-sm font-medium text-slate-300">Game</label>
      <select id="msg-game" className="v2-input max-w-xl !py-2.5 !text-base" value={session.id} onChange={(e) => setParams({ game: e.target.value }, { replace: true })}>
        {sessions.map((s) => <option key={s.id} value={s.id}>{formatDateShort(s.session_date)}, {formatTime(s.start_time)} · {s.title}{receiptNote(receipts.filter((r) => r.session_id === s.id).length)}</option>)}
      </select>

      {failed ? (
        <div className="py-12">
          <p className="text-slate-300">Couldn't load this game's bookings.</p>
          <button onClick={() => load()} className="adm-btn mt-3 min-h-[40px]">Try again</button>
        </div>
      ) : !bookings ? (
        <div className="flex min-h-[30vh] items-center justify-center"><Spinner className="h-7 w-7 text-vsb-500" /></div>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">{taken} of {session.maximum_capacity} places taken</p>

          <section className="mt-10" aria-labelledby="msg-review">
            <SectionTitle id="msg-review">Receipts to check ({review.length})</SectionTitle>
            {review.length === 0 ? <p className="text-sm text-slate-400">No receipts waiting.</p> : (
              <ul className="divide-y divide-ink-700">
                {review.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {b.receipt_path && <ReceiptPreview path={b.receipt_path} name={bookingDisplayName(b, b.profile)} className="h-16 w-12 object-cover" />}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-chalk">{bookingDisplayName(b, b.profile)}</p>
                        <p className="text-sm text-muted">{amountText(b)}{b.receipt_uploaded_at && ` · sent ${formatDateTime(b.receipt_uploaded_at)}`}</p>
                      </div>
                    </div>
                    <button onClick={() => setSelected(b)} className="adm-btn min-h-[40px]">Approve or reject</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-10" aria-labelledby="msg-unpaid">
            <SectionTitle id="msg-unpaid">Not paid yet ({unpaid.length})</SectionTitle>
            {unpaid.length === 0 ? <p className="text-sm text-slate-400">Nobody to chase.</p> : (
              <ul className="divide-y divide-ink-700">
                {unpaid.map((b) => {
                  const wa = whatsappReminder(b);
                  const name = bookingDisplayName(b, b.profile);
                  return (
                    <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-chalk">{name}</p>
                        <p className="text-sm text-muted">
                          {amountText(b)} · booked {formatDateTime(b.created_at)}
                          {b.is_guest && ` · guest of ${b.profile.short_name || b.profile.full_name}`}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => remind(b)} disabled={busy === b.id || reminded.has(b.id)} aria-label={`Remind ${name} in the app`} className="adm-btn min-h-[40px]">
                          <Bell className="h-4 w-4" aria-hidden /> {reminded.has(b.id) ? 'Reminded' : 'Remind in app'}
                        </button>
                        {wa
                          ? <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`Remind ${name} on WhatsApp`} className="adm-btn min-h-[40px]"><MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp</a>
                          : <span className="self-center text-sm text-muted">No phone number</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <div className="mt-10 grid gap-10 lg:grid-cols-2">
            <section aria-labelledby="msg-players">
              <SectionTitle id="msg-players">Message players</SectionTitle>
              <label htmlFor="msg-audience" className="mb-1.5 block text-sm font-medium text-slate-300">Send to</label>
              <select id="msg-audience" className="v2-input !py-2.5 !text-base" value={audience} onChange={(e) => { setAudience(e.target.value as Audience); setConfirming(false); }}>
                {(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
              </select>
              <label htmlFor="msg-text" className="mb-1.5 mt-4 block text-sm font-medium text-slate-300">Message</label>
              <textarea id="msg-text" rows={5} maxLength={MAX_MESSAGE} className="v2-input !text-base" value={message}
                onChange={(e) => { setMessage(e.target.value); setConfirming(false); }} placeholder="e.g. We've moved to Court B. Same time." />
              <p className="mt-1.5 text-sm text-muted">Shows under the bell in the app, and on the phones of players who turned notifications on. Guests don't have one, so the person who booked them gets it.{audience === 'all' ? " Also stays on the game's page for everyone with a place, including people who book later." : ' Not shown on the game\'s page.'}</p>
              {confirming ? (
                <div className="mt-4">
                  <p className="text-sm text-slate-200">Send this to {people}? You can't take it back.</p>
                  <div className="mt-2 flex gap-2">
                    <button onClick={sendMessage} disabled={busy === 'message'} className="v2-btn-primary">
                      {busy === 'message' ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" aria-hidden />} Yes, send
                    </button>
                    <button onClick={() => setConfirming(false)} disabled={busy === 'message'} className="adm-btn min-h-[40px]">Back</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setConfirming(true)} disabled={!message.trim() || recipients.length === 0} className="v2-btn-primary mt-4">
                  <Send className="h-4 w-4" aria-hidden /> {recipients.length === 0 ? 'Nobody to send to' : `Send to ${people}`}
                </button>
              )}
              {updates.length > 0 && (
                <div className="mt-8">
                  <h3 className="mb-2 font-semibold text-chalk">On the game's page</h3>
                  <ul className="divide-y divide-ink-700 border-y border-ink-700">
                    {updates.map((u) => (
                      <li key={u.id} className="flex items-start justify-between gap-3 py-3">
                        <div className="min-w-0">
                          <p className="whitespace-pre-wrap break-words text-slate-200">{u.message}</p>
                          <p className="mt-0.5 text-sm text-muted">{formatDateTime(u.created_at)}</p>
                        </div>
                        {removing === u.id ? (
                          <div className="flex flex-shrink-0 gap-2">
                            <button onClick={() => removeUpdate(u.id)} disabled={busy === u.id} className="adm-btn min-h-[40px] !text-red-300">Yes, remove</button>
                            <button onClick={() => setRemoving(null)} disabled={busy === u.id} className="adm-btn min-h-[40px]">Keep</button>
                          </div>
                        ) : (
                          <button onClick={() => setRemoving(u.id)} aria-label="Remove from the game's page" className="adm-btn min-h-[40px] flex-shrink-0"><Trash2 className="h-4 w-4" aria-hidden /></button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-sm text-muted">Removing one takes it off the page. It stays in the notifications already sent.</p>
                </div>
              )}
            </section>

            <section aria-labelledby="msg-group">
              <SectionTitle id="msg-group">Text for your group chat</SectionTitle>
              <div className="flex gap-5" role="group" aria-label="Which text">
                {(Object.keys(GROUP_LABEL) as GroupText[]).map((g) => (
                  <button key={g} onClick={() => { edited.current = false; setGroupText(g); }} aria-pressed={groupText === g} className="vsb-tab py-2">{GROUP_LABEL[g]}</button>
                ))}
              </div>
              <textarea aria-label={`${GROUP_LABEL[groupText]} text`} rows={12} className="v2-input mt-3" value={draft} onChange={(e) => { edited.current = true; setDraft(e.target.value); }} />
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={copyDraft} className="adm-btn min-h-[40px]"><Copy className="h-4 w-4" aria-hidden /> Copy</button>
                <a href={`https://wa.me/?text=${encodeURIComponent(draft)}`} target="_blank" rel="noopener noreferrer" className="adm-btn min-h-[40px]"><MessageCircle className="h-4 w-4" aria-hidden /> Share on WhatsApp</a>
              </div>
            </section>
          </div>
        </>
      )}

      {phone}

      {selected && <BookingDetailSheet booking={selected} onClose={() => setSelected(null)} onChanged={() => { load(); refresh(); }} />}
    </div>
  );
}
