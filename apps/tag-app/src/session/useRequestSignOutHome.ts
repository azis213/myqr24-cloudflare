import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { HOME } from "../routes";
import { SIGN_OUT_STATE } from "./signOut";

/**
 * Abmelden anfordern: nur zur Startseite navigieren und die Absicht im
 * Router-State markieren.
 *
 * Die Sitzung bleibt dabei bestehen – die Guard-Route bleibt ruhig und `/`
 * committet normal. `SignOutOnHome` führt das eigentliche `signOut()` erst
 * dort aus.
 */
export function useRequestSignOutHome(): () => void {
  const navigate = useNavigate();

  return useCallback(() => {
    navigate(HOME, { replace: true, state: SIGN_OUT_STATE });
  }, [navigate]);
}
