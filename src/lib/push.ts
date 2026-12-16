import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

// Phone notifications. Every in-app notification is also pushed to the browsers
// where the member turned this on (database trigger → push-notify function →
// public/sw.js). The setting is per device, so it lives in the browser itself.

const KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;

/**
 * hidden: not set up for this site, or still checking. ios: iPhone/iPad browsers
 * only allow it once VSB is on the Home Screen.
 */
export type PushState = 'hidden' | 'unsupported' | 'ios' | 'blocked' | 'off' | 'on';

// Remembers who turned it on here, so signing back in turns it on again.
const flag = (userId: string) => `vsb.push.${userId}`;
const remember = (userId: string, on: boolean) => {
  try { if (on) localStorage.setItem(flag(userId), '1'); else localStorage.removeItem(flag(userId)); } catch { /* private mode */ }
};
const remembered = (userId: string) => { try { return localStorage.getItem(flag(userId)) === '1'; } catch { return false; } };

const CHANGED = 'vsb-push-changed';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// iPadOS says it's a Mac; touch tells them apart.
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// Where a notification leads. Mirrors path() in supabase/functions/push-notify
// (the bell keeps My Games for the player's own bookings).
export const notificationPath = (type: string) =>
  ['host_new_booking', 'host_waitlist', 'host_receipt', 'host_cancellation'].includes(type) ? '/admin/messages' : '/bookings';

function keyBytes(key: string): Uint8Array {
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

async function readState(): Promise<PushState> {
  if (!KEY) return 'hidden';
  if (!supported()) return isIos() ? 'ios' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await currentSubscription()) ? 'on' : 'off';
}

async function subscribe(): Promise<void> {
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const key = keyBytes(KEY!);
  let sub = await reg.pushManager.getSubscription();
  // Made with an older key: the server can't send to it any more.
  const old = sub?.options.applicationServerKey;
  if (sub && old && new Uint8Array(old).join() !== key.join()) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { keys } = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth });
  if (error) {
    await sub.unsubscribe(); // otherwise it would look on but never arrive
    throw error;
  }
}

// Call from a tap: browsers only ask for permission then.
export async function enablePush(userId: string, welcome: { title: string; message: string }): Promise<PushState> {
  if ((await Notification.requestPermission()) !== 'granted') return readState();
  await subscribe();
  remember(userId, true);
  // The first real one, so they can see that it works.
  await supabase.from('notifications').insert({
    user_id: userId, notification_type: 'push_on', ...welcome,
    delivery_channel: 'in_app', delivery_status: 'Sent', sent_at: new Date().toISOString(),
  });
  window.dispatchEvent(new Event(CHANGED));
  return 'on';
}

async function unsubscribe(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
  await sub.unsubscribe(); // this alone stops it, even if the line above failed
}

export async function disablePush(userId: string): Promise<PushState> {
  await unsubscribe();
  remember(userId, false);
  window.dispatchEvent(new Event(CHANGED));
  return 'off';
}

// Signing out: this device must stop showing that member's notifications.
// Never holds up the sign-out for long.
export async function detachPush(): Promise<void> {
  if (!KEY || !supported()) return;
  try {
    await Promise.race([unsubscribe(), new Promise((r) => setTimeout(r, 3000))]);
  } catch (e) {
    console.error('Failed to turn off phone notifications:', e);
  }
}

// On opening the app: browsers sometimes replace the address, and someone else
// may have signed in on this device. If this member turned it on here, save it
// again; if it was somebody else, stop it.
export async function syncPush(userId: string): Promise<void> {
  if (!KEY || !supported()) return;
  try {
    if (Notification.permission === 'granted' && remembered(userId)) await subscribe();
    else await (await currentSubscription())?.unsubscribe();
    window.dispatchEvent(new Event(CHANGED));
  } catch (e) {
    console.error('Failed to refresh phone notifications:', e);
  }
}

export function usePushState() {
  const [state, setState] = useState<PushState>('hidden');
  const refresh = useCallback(() => { readState().then(setState).catch(() => setState('unsupported')); }, []);
  useEffect(() => {
    refresh();
    window.addEventListener(CHANGED, refresh);
    window.addEventListener('focus', refresh); // back from the phone's settings
    return () => { window.removeEventListener(CHANGED, refresh); window.removeEventListener('focus', refresh); };
  }, [refresh]);
  return { state, setState };
}
