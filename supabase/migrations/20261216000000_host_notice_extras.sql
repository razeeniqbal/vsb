/*
# Host notices: every game for admins, and the waiting list

1. `profiles.notify_all_games`: an admin can ask for the host notices (bookings,
   receipts, cancellations, waiting list) of every game, not only the ones they
   host. Ignored for anyone who isn't an admin.
2. Someone moving up from the waiting list used to reach the host as "booked a
   place". It now says what happened (`host_waitlist`).

Needs 20261215010000. Additive: existing notices and the game's host don't change.
*/

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notify_all_games boolean NOT NULL DEFAULT false;

-- p_count places changed at once (someone booking with friends is one notice).
CREATE OR REPLACE FUNCTION public.notify_session_host(p_type text, p_session_id uuid, p_booker uuid, p_booking_id uuid, p_count integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_game text;
  v_places text := CASE WHEN p_count = 1 THEN 'a place' ELSE p_count || ' places' END;
BEGIN
  SELECT COALESCE(NULLIF(short_name, ''), full_name) INTO v_name FROM profiles WHERE id = p_booker;
  SELECT title INTO v_game FROM sessions WHERE id = p_session_id;

  INSERT INTO notifications (user_id, booking_id, notification_type, title, message, delivery_channel, delivery_status, sent_at)
  SELECT r.id, p_booking_id, p_type,
    CASE p_type WHEN 'host_new_booking' THEN 'New booking'
                WHEN 'host_waitlist' THEN 'Up from the waiting list'
                WHEN 'host_receipt' THEN 'Receipt to check'
                ELSE 'Booking cancelled' END,
    CASE p_type WHEN 'host_new_booking' THEN v_name || ' booked ' || v_places || ' in "' || v_game || '".'
                WHEN 'host_waitlist' THEN v_name || ' got a place in "' || v_game || '" from the waiting list. Payment is still to come.'
                WHEN 'host_receipt' THEN v_name || ' sent a receipt for "' || v_game || '".'
                ELSE v_name || ' cancelled ' || v_places || ' in "' || v_game || '".' END,
    'in_app', 'Sent', now()
  FROM (
    SELECT session_host_id(p_session_id) AS id
    UNION -- the host once, even when they also follow every game
    SELECT p.id FROM profiles p WHERE p.role = 'admin' AND p.notify_all_games
  ) r
  WHERE r.id IS NOT NULL AND r.id IS DISTINCT FROM p_booker;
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
  -- bookings_leave_waitlist has already marked a waiting player 'Booked' by now
  -- (row triggers run first), in this same transaction, so updated_at = now().
  PERFORM notify_session_host(
    CASE WHEN EXISTS (SELECT 1 FROM waiting_list w
                      WHERE w.session_id = n.session_id AND w.user_id = n.user_id
                        AND w.status = 'Booked' AND w.updated_at = now())
         THEN 'host_waitlist' ELSE 'host_new_booking' END,
    n.session_id, n.user_id, (array_agg(n.id ORDER BY n.is_guest))[1], count(*)::integer)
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
