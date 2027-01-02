/*
# Raising a game's limit fills the new places at once

promote_waitlist ran when a booking was cancelled, and otherwise only from the
five-minute job. So after an admin raised the limit, people stayed on the
waiting list for up to five minutes next to open places. Now saving a higher
limit moves them up straight away. The five-minute job stays as the backup.
*/

CREATE OR REPLACE FUNCTION public.promote_waitlist_on_more_places()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM promote_waitlist(NEW.id);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- Never stop the game from being saved; the five-minute job tries again.
  RAISE WARNING 'promote_waitlist_on_more_places failed: %', SQLERRM;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.promote_waitlist_on_more_places() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sessions_promote_waitlist ON public.sessions;
CREATE TRIGGER sessions_promote_waitlist
  AFTER UPDATE OF maximum_capacity ON public.sessions
  FOR EACH ROW WHEN (NEW.maximum_capacity > OLD.maximum_capacity)
  EXECUTE FUNCTION public.promote_waitlist_on_more_places();
