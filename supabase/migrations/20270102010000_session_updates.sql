/*
# Updates from the host, on the game's page

A message to everyone in a game only reached the bell of whoever was booked at
that moment. It is now also kept here, so people who book later or move up from
the waiting list can read it on the game's page.

- Read: players holding a place (their own booking, or one a friend made for
  them), the game's organizer, and admins. Never the public: a message can hold
  a door code or a phone number.
- Write and remove: admins, and the organizer of that game. No editing, and no
  replies.
*/

CREATE TABLE IF NOT EXISTS public.session_updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  author_id uuid DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (length(btrim(message)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS session_updates_session ON public.session_updates (session_id, created_at DESC);

ALTER TABLE public.session_updates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.session_updates FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.session_updates TO authenticated;
GRANT INSERT (session_id, message) ON public.session_updates TO authenticated; -- author and time are set here

DROP POLICY IF EXISTS session_updates_select ON public.session_updates;
CREATE POLICY session_updates_select ON public.session_updates FOR SELECT TO authenticated
  USING (
    is_admin() OR owns_session(session_id)
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.session_id = session_updates.session_id
        AND (SELECT auth.uid()) IN (b.user_id, b.guest_user_id)
        AND b.booking_status IN ('Pending Payment', 'Confirmed')
    )
  );

DROP POLICY IF EXISTS session_updates_insert ON public.session_updates;
CREATE POLICY session_updates_insert ON public.session_updates FOR INSERT TO authenticated
  WITH CHECK ((is_admin() OR owns_session(session_id)) AND author_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS session_updates_delete ON public.session_updates;
CREATE POLICY session_updates_delete ON public.session_updates FOR DELETE TO authenticated
  USING (is_admin() OR owns_session(session_id));
