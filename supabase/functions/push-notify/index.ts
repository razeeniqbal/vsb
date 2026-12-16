import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { Buffer } from "node:buffer";
import { createECDH } from "node:crypto";
import webpush from "npm:web-push@3.6.7";

// Sends one in-app notification to the phones where that member turned
// notifications on.
//
// Called by the database (pg_net) right after the notification is created. The
// caller only says WHICH notification; who gets it and what it says come from the
// database, and each one is pushed at most once (the row is claimed atomically).
//
// Secret: VAPID_PRIVATE_KEY. Its public half is the site's VITE_VAPID_PUBLIC_KEY.
// Create a pair once with `npx web-push generate-vapid-keys`; changing it later
// means phones only get notifications again after VSB is next opened on them.

const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://vsb.madebyrazeen.com").replace(/\/$/, "");

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// Where tapping it goes. Mirrors notificationPath in src/lib/push.ts.
function path(type: string, bookingId: string | null, sessionId: string | null): string {
  if (type === "host_new_booking" || type === "host_receipt" || type === "host_cancellation") {
    return sessionId ? `/admin/messages?game=${sessionId}` : "/admin/messages";
  }
  if (type.startsWith("organizer_") || type === "push_on") return "/profile";
  return bookingId ? `/bookings/${bookingId}` : "/bookings";
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { notificationId } = await req.json();
    if (!notificationId || typeof notificationId !== "string") return json({ error: "notificationId is required" }, 400);

    const privateKey = Deno.env.get("VAPID_PRIVATE_KEY")?.trim();
    if (!privateKey) return json({ skipped: "push is not configured" });
    const pair = createECDH("prime256v1");
    // Bytes, not text: Supabase's Deno version refuses a string here.
    pair.setPrivateKey(Buffer.from(privateKey, "base64url"));
    const publicKey = pair.getPublicKey("base64url");

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: n } = await admin
      .from("notifications")
      .update({ pushed_at: new Date().toISOString() })
      .eq("id", notificationId)
      .is("pushed_at", null)
      .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
      .select("user_id, booking_id, notification_type, title, message")
      .maybeSingle();
    // The public key lets anyone check it matches the site's VITE_VAPID_PUBLIC_KEY.
    if (!n) return json({ skipped: "nothing to push", publicKey });

    const { data: subs } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id);
    if (!subs?.length) return json({ skipped: "no phones" });

    const { data: booking } = n.booking_id
      ? await admin.from("bookings").select("session_id").eq("id", n.booking_id).maybeSingle()
      : { data: null };

    const payload = JSON.stringify({
      title: String(n.title).slice(0, 120),
      body: String(n.message).slice(0, 600),
      url: path(n.notification_type, n.booking_id, booking?.session_id ?? null),
      tag: notificationId,
    });

    const results = await Promise.all(subs.map(async (s) => {
      try {
        const r = webpush.generateRequestDetails(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          { TTL: 86400, urgency: "high", vapidDetails: { subject: SITE_URL, publicKey, privateKey } },
        );
        const res = await fetch(r.endpoint, {
          method: r.method, headers: r.headers as Record<string, string>, body: r.body,
          redirect: "manual", signal: AbortSignal.timeout(10_000),
        });
        await res.body?.cancel();
        if (res.ok) return "sent";
        // The phone turned notifications off or removed the app.
        if (res.status === 404 || res.status === 410) {
          await admin.from("push_subscriptions").delete().eq("id", s.id);
          return "gone";
        }
        console.error("[Push] refused:", res.status, new URL(s.endpoint).host);
        return "failed";
      } catch (err) {
        console.error("[Push] failed:", (err as Error).message);
        return "failed";
      }
    }));

    const count = (k: string) => results.filter((r) => r === k).length;
    return json({ sent: count("sent"), gone: count("gone"), failed: count("failed") });
  } catch (err) {
    return json({ error: (err as Error).message }, 500);
  }
});
