import { supabase } from './supabase';
import { ADMIN_BOOKING_SELECT, amountDue, type AdminBooking } from './adminBookings';
import { PLACE_HOLDING } from './adminSessions';
import { bookingDisplayName, formatPrice } from './format';
import { bookingLink, sessionLink } from './site';
import { whatsappLink } from './settings';
import type { Session } from '@/types/database';

// Console → Messages: what the Telegram bot does for the club group, for one
// game at a time and on the web, so organizers don't need the group.
// Group texts are in Malay and mirror supabase/functions/telegram-webhook
// (buildSlotOpenMessage, buildNotifyMessage, buildReminderText).

const HOLD_HOURS = 12;
const MALAY_DAYS = ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'];

function malayDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return `${d.getDate()} ${d.toLocaleDateString('en-MY', { month: 'long' })} (${MALAY_DAYS[d.getDay()]})`;
}

// "20:00:00" -> "8.00PM", the style used in the group announcements.
function slotTime(time: string): string {
  const [h, m] = time.split(':');
  const hour = parseInt(h, 10);
  return `${hour % 12 || 12}.${m}${hour >= 12 ? 'PM' : 'AM'}`;
}

// Bookings holding a place in the game, oldest first.
export async function fetchGameBookings(sessionId: string): Promise<AdminBooking[]> {
  const { data, error } = await supabase.from('bookings').select(ADMIN_BOOKING_SELECT)
    .eq('session_id', sessionId).in('booking_status', PLACE_HOLDING).order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []) as unknown as AdminBooking[];
}

// ------------------------------------------------------------ group texts ---
export function slotOpenText(s: Session): string {
  return [
    'SLOT OPEN', '',
    s.title.toUpperCase(), '',
    `📍: ${s.venue_name}`,
    `📆: ${malayDate(s.session_date).toUpperCase()}`,
    `⏰: ${slotTime(s.start_time)} - ${slotTime(s.end_time)}`,
    `💵: ${s.price > 0 ? `${formatPrice(s.price)} per pax` : 'TBC per pax'}`, '',
    `Booking: ${sessionLink(s.id)}`,
  ].join('\n');
}

export function slotsLeftText(s: Session, taken: number): string {
  const left = s.maximum_capacity - taken;
  const header = `${s.title.toUpperCase()} (${malayDate(s.session_date).toUpperCase()})`;
  return left <= 0
    ? `${header}\n\nUPDATE: SLOT DAH PENUH! 🏐\nTerima kasih semua yang dah daftar. Nak masuk waiting list, join di sini. Kalau ada slot kosong, sistem akan masukkan anda secara automatik:\n${sessionLink(s.id)}`
    : `${header}\n\nUPDATE: SLOT TINGGAL LAGI ${left} ORANG\nMana yang belum bayar sila bayar & upload resit. Booking yang tak bayar dalam ${HOLD_HOURS} jam akan dibatalkan dan slot diberi kepada waiting list.\n\nBooking: ${sessionLink(s.id)}`;
}

// --------------------------------------------------------------- reminders ---
// Holds a place, not paid, and no receipt to review yet.
export const owesPayment = (b: AdminBooking) =>
  b.booking_status === 'Pending Payment' && b.payment_status !== 'Paid' && !b.receipt_path;
export const needsReview = (b: AdminBooking) =>
  b.booking_status === 'Pending Payment' && b.payment_status !== 'Paid' && !!b.receipt_path;

export function whatsappReminder(b: AdminBooking): string | null {
  const phone = b.is_guest ? b.guest_phone : b.profile.phone_number;
  if (!phone) return null;
  const due = amountDue(b);
  return whatsappLink(phone,
    `Hai ${bookingDisplayName(b, b.profile)}! 👋\nSlot anda untuk *${b.session.title}* (${malayDate(b.session.session_date)}) masih belum dibayar${due > 0 ? ` (${formatPrice(due)})` : ''}.\n\n` +
    `Sila bayar dan muat naik resit dalam masa ${HOLD_HOURS} jam dari tempahan (atau sebelum 2 jam sebelum game). Jika tidak, slot akan dilepaskan kepada senarai menunggu.\n\n` +
    `Bayar di sini: ${bookingLink(b.id)}\n\nTerima kasih! 🙏`);
}

// --------------------------------------------------------- in-app messages ---
// One per person: someone who also booked for a friend gets a single message.
// The database only accepts these for bookings on the sender's own games
// (notifications_insert_organizer), or from admins.
export function uniqueBookers(bookings: AdminBooking[], exceptUserId?: string): AdminBooking[] {
  const seen = new Set<string>(exceptUserId ? [exceptUserId] : []);
  return bookings.filter((b) => !seen.has(b.user_id) && !!seen.add(b.user_id));
}

async function notify(bookings: AdminBooking[], type: string, title: string, message: (b: AdminBooking) => string): Promise<string | null> {
  const { error } = await supabase.from('notifications').insert(bookings.map((b) => ({
    user_id: b.user_id,
    booking_id: b.id,
    notification_type: type,
    title,
    message: message(b),
    delivery_channel: 'in_app',
    delivery_status: 'Sent',
    sent_at: new Date().toISOString(),
  })));
  return error?.message ?? null;
}

export const sendPaymentReminder = (b: AdminBooking) =>
  notify([b], 'payment_reminder', 'Payment reminder', () => {
    const due = amountDue(b);
    const who = b.is_guest ? ` for ${bookingDisplayName(b, b.profile)}` : '';
    return `Your place${who} in "${b.session.title}"${due > 0 ? ` (${formatPrice(due)})` : ''} isn't paid yet. Pay and upload your receipt to keep it.`;
  });

export const sendGameMessage = (session: Session, to: AdminBooking[], text: string) =>
  notify(to, 'host_message', session.title, () => text);
