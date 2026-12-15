/*
# Admins can be paid to their own QR

Until now only organizers had a payment QR, and every admin's games used the
club QR. An admin can now save their own, and a game can name one admin to be
paid (sessions.payee_id).

Why a column and not created_by: "club" games are also created by an admin, so
going by created_by would move all of an admin's club games to their personal
QR the moment they uploaded one. payee_id NULL = exactly as before.

Additive: no existing game changes.
*/

ALTER TABLE public.sessions
  ADD COLUMN IF NOT EXISTS payee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.sessions.payee_id IS
  'Admin whose own QR players pay for this game. NULL = the organizer who owns it, or the club QR.';
CREATE INDEX IF NOT EXISTS idx_sessions_payee ON public.sessions (payee_id) WHERE payee_id IS NOT NULL;

-- Admins save their own payment details (own row only, like organizers).
CREATE POLICY organizer_payment_insert_own_admin ON public.organizer_payment_profiles
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()) AND is_admin());
CREATE POLICY organizer_payment_update_own_admin ON public.organizer_payment_profiles
  FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid()) AND is_admin())
  WITH CHECK (user_id = (SELECT auth.uid()) AND is_admin());

-- Where to pay for a session:
--   an organizer's game  -> always that organizer (payee_id is ignored)
--   payee_id is an admin -> that admin
--   otherwise, or no QR saved -> no row, and the app shows the club QR
CREATE OR REPLACE FUNCTION public.session_payment_details(p_session_id uuid)
RETURNS TABLE (qr_path text, bank_name text, account_name text, account_number text, organizer_name text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pp.qr_path, pp.bank_name, pp.account_name, pp.account_number,
         COALESCE(NULLIF(p.short_name, ''), p.full_name)
  FROM sessions s
  LEFT JOIN profiles owner ON owner.id = s.created_by AND owner.role = 'organizer'
  LEFT JOIN profiles payee ON payee.id = s.payee_id AND payee.role = 'admin'
  JOIN profiles p ON p.id = COALESCE(owner.id, payee.id)
  JOIN organizer_payment_profiles pp ON pp.user_id = p.id AND pp.qr_path IS NOT NULL
  WHERE s.id = p_session_id AND auth.uid() IS NOT NULL;
$$;
