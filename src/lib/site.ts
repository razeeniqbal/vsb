// Public address of the player app, used in links we send out (Telegram,
// WhatsApp). Override per environment with VITE_SITE_URL.
export const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://vsb.madebyrazeen.com').replace(/\/$/, '');

export const bookingLink = (bookingId: string) => `${SITE_URL}/bookings/${bookingId}`;

// A game's short address: /g/ + the first 8 characters of its id. The long
// /sessions/<id> address still works, for links already shared.
export const sessionPath = (sessionId: string) => `/g/${sessionId.slice(0, 8)}`;
export const sessionLink = (sessionId: string) => `${SITE_URL}${sessionPath(sessionId)}`;

// The range of full ids a short code can stand for (ids can't be searched by
// prefix), or null if it isn't a code.
export function sessionCodeRange(code: string): [from: string, to: string] | null {
  if (!/^[0-9a-f]{8}$/i.test(code)) return null;
  return [`${code}-0000-0000-0000-000000000000`, `${code}-ffff-ffff-ffff-ffffffffffff`];
}
