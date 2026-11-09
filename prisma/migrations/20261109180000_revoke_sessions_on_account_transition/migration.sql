-- D-034 / F1-05. Cualquier UPDATE que cambie User.status o User.deletedAt
-- borra las sesiones de esa cuenta en la misma transacción, aunque nadie
-- presente la cookie. Un no-op (el valor no cambia) no entra en el WHEN.
-- Un UPDATE de lastLoginAt no menciona esas columnas y no dispara el trigger.
-- No es una migración destructiva de columnas. No hay API HTTP de baja.

CREATE OR REPLACE FUNCTION public.revoke_sessions_on_account_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  DELETE FROM public."Session" WHERE "userId" = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_account_transition_revoke_sessions ON public."User";

CREATE TRIGGER user_account_transition_revoke_sessions
AFTER UPDATE OF status, "deletedAt" ON public."User"
FOR EACH ROW
WHEN (
  OLD.status IS DISTINCT FROM NEW.status
  OR OLD."deletedAt" IS DISTINCT FROM NEW."deletedAt"
)
EXECUTE FUNCTION public.revoke_sessions_on_account_transition();
