/*
# Phone notifications (web push)

Every in-app notification (a row in `notifications`) is also pushed to the
phones and browsers where that person turned notifications on.

1. `push_subscriptions`: one row per browser/phone. Written only through
   save_push_subscription / remove_push_subscription, because a phone can change
   hands (someone else signs in on it) and the row then has to move with it.
2. Hosts get notifications too: a new booking, a receipt to check, a player
   cancelling. The host is the same person players pay (see
   20261215000000_admin_payment_qr.sql): the organizer who owns the game, else the
   admin picked as host, else the admin who created it.
3. Organizers can only send players the three kinds of notice the console offers,
   and only a few a day per player and game, since each one now buzzes a phone.
4. A trigger asks the push-notify edge function (pg_net) to send each one, using
   the same two vault entries as waitlist_group_notify.

Needs 20261215000000 first. Additive. Failures never affect the booking or the
in-app notification.
*/

-- -------------------------------------------------------- subscriptions ---
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Only the real browser push services: the server posts to this address.
  endpoint text NOT NULL UNIQUE CHECK (
    length(endpoint) <= 1000
    AND endpoint ~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/'
  ),
  p256dh text NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{80,100}=*$'),
  auth text NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{20,30}=*$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
  -- Ten devices is plenty; the ones not opened for longest go first.
  DELETE FROM push_subscriptions WHERE id IN (
    SELECT id FROM push_subscriptions WHERE user_id = auth.uid()
    ORDER BY updated_at DESC, (endpoint = p_endpoint) DESC OFFSET 10
  );
END;
$$;
REVOKE ALL ON FUNCTION public.save_push_subscription(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_push_subscription(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_push_subscription(p_endpoint text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM push_subscriptions WHERE endpoint = p_endpoint AND user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.remove_push_subscription(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_push_subscription(text) TO authenticated;

-- ---------------------------------------------------- notices for hosts ---
CREATE OR REPLACE FUNCTION public.session_host_id(p_session_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN owner.role = 'organizer' THEN owner.id
              WHEN payee.id IS NOT NULL THEN payee.id
              WHEN owner.role = 'admin' THEN owner.id END
  FROM sessions s
  LEFT JOIN profiles owner ON owner.id = s.created_by
  LEFT JOIN profiles payee ON payee.id = s.payee_id AND payee.role = 'admin'
  WHERE s.id = p_session_id;
$$;
REVOKE ALL ON FUNCTION public.session_host_id(uuid) FROM PUBLIC, anon, authenticated;

-- p_count places changed at once (someone booking with friends is one notice).
CREATE OR REPLACE FUNCTION public.notify_session_host(p_type text, p_session_id uuid, p_booker uuid, p_booking_id uuid, p_count integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_host uuid := session_host_id(p_session_id);
  v_name text;
  v_game text;
  v_places text := CASE WHEN p_count = 1 THEN 'a place' ELSE p_count || ' places' END;
BEGIN
  IF v_host IS NULL OR v_host = p_booker THEN RETURN; END IF;
  SELECT COALESCE(NULLIF(short_name, ''), full_name) INTO v_name FROM profiles WHERE id = p_booker;
  SELECT title INTO v_game FROM sessions WHERE id = p_session_id;

  INSERT INTO notifications (user_id, booking_id, notification_type, title, message, delivery_channel, delivery_status, sent_at)
  VALUES (v_host, p_booking_id, p_type,
    CASE p_type WHEN 'host_new_booking' THEN 'New booking'
                WHEN 'host_receipt' THEN 'Receipt to check'
                ELSE 'Booking cancelled' END,
    CASE p_type WHEN 'host_new_booking' THEN v_name || ' booked ' || v_places || ' in "' || v_game || '".'
                WHEN 'host_receipt' THEN v_name || ' sent a receipt for "' || v_game || '".'
                ELSE v_name || ' cancelled ' || v_places || ' in "' || v_game || '".' END,
    'in_app', 'Sent', now());
END;
$$;
REVOKE ALL ON FUNCTION public.notify_session_host(text, uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_host_of_new_bookings()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Starters are added by the host and start Confirmed, so they don't count.
  PERFORM notify_session_host('host_new_booking', n.session_id, n.user_id,
                              (array_agg(n.id ORDER BY n.is_guest))[1], count(*)::integer)
  FROM new_rows n
  WHERE n.booking_status = 'Pending Payment'
  GROUP BY n.session_id, n.user_id;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_host_of_new_bookings failed: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_host_of_new_bookings() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_notify_host_insert ON public.bookings;
CREATE TRIGGER bookings_notify_host_insert
  AFTER INSERT ON public.bookings
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.notify_host_of_new_bookings();

CREATE OR REPLACE FUNCTION public.notify_host_of_booking_changes()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- One receipt can cover a whole party.
  PERFORM notify_session_host('host_receipt', n.session_id, n.user_id,
                              (array_agg(n.id ORDER BY n.is_guest))[1], count(*)::integer)
  FROM new_rows n JOIN old_rows o ON o.id = n.id
  WHERE n.receipt_path IS NOT NULL AND n.receipt_path IS DISTINCT FROM o.receipt_path
    AND n.booking_status = 'Pending Payment'
  GROUP BY n.session_id, n.user_id, n.receipt_path;

  PERFORM notify_session_host('host_cancellation', n.session_id, n.user_id,
                              (array_agg(n.id ORDER BY n.is_guest))[1], count(*)::integer)
  FROM new_rows n JOIN old_rows o ON o.id = n.id
  WHERE n.booking_status = 'Cancelled by Player' AND o.booking_status IN ('Pending Payment', 'Confirmed')
  GROUP BY n.session_id, n.user_id;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_host_of_booking_changes failed: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_host_of_booking_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS bookings_notify_host_update ON public.bookings;
CREATE TRIGGER bookings_notify_host_update
  AFTER UPDATE ON public.bookings
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.notify_host_of_booking_changes();

-- ------------------------------------------------ limits for organizers ---
-- Organizers can't read players' notifications, so counting needs its own
-- function. It only answers for their own games.
CREATE OR REPLACE FUNCTION public.host_notices_today(p_booking_id uuid, p_type text)
RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::integer
  FROM notifications n JOIN bookings b ON b.id = n.booking_id
  WHERE n.booking_id = p_booking_id AND n.notification_type = p_type
    AND n.created_at > now() - interval '24 hours' AND owns_session(b.session_id);
$$;
REVOKE ALL ON FUNCTION public.host_notices_today(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.host_notices_today(uuid, text) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_notifications_booking ON public.notifications(booking_id);

CREATE OR REPLACE FUNCTION public.guard_host_notification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_limit integer;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') OR NEW.user_id = auth.uid() OR is_admin() THEN
    RETURN NEW;
  END IF;
  v_limit := CASE NEW.notification_type
    WHEN 'host_message' THEN 5 WHEN 'booking_confirmation' THEN 5 WHEN 'payment_reminder' THEN 3 END;
  IF v_limit IS NULL THEN
    RAISE EXCEPTION 'Organizers can''t send that kind of notice' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF length(NEW.title) > 200 OR length(NEW.message) > 600 THEN
    RAISE EXCEPTION 'That message is too long' USING ERRCODE = 'check_violation';
  END IF;
  NEW.created_at := now(); -- the count below relies on it
  IF host_notices_today(NEW.booking_id, NEW.notification_type) >= v_limit THEN
    RAISE EXCEPTION 'Daily limit reached: a player can get % of these a day for one game. Try again tomorrow.', v_limit
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_host_notification() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notifications_guard_host ON public.notifications;
CREATE TRIGGER notifications_guard_host
  BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_host_notification();

-- ----------------------------------------------------------------- push ---
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS pushed_at timestamptz;

CREATE OR REPLACE FUNCTION public.push_notification()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url text;
  v_key text;
BEGIN
  -- Not for what the player just did themselves, on that same screen.
  IF NEW.delivery_channel <> 'in_app' OR NEW.notification_type IN ('booking_locked', 'booking_cancellation') THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM push_subscriptions WHERE user_id = NEW.user_id) THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'waitlist_notify_url';
  SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'waitlist_notify_anon_key';
  IF v_url IS NULL OR v_key IS NULL THEN
    RETURN NULL;
  END IF;
  PERFORM net.http_post(
    url := v_url || '/functions/v1/push-notify',
    body := jsonb_build_object('notificationId', NEW.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key)
  );
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'push_notification failed: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.push_notification() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notifications_push ON public.notifications;
CREATE TRIGGER notifications_push
  AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.push_notification();
