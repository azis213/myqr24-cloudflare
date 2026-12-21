import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { HOME } from "../routes";
import { isSignOutRequest } from "../session/signOut";
import { useSession } from "../session/useSession";

/**
 * Führt das Abmelden **auf der Startseite** aus.
 *
 * Der Klick auf „Abmelden" navigiert nur nach `/` und setzt
 * `SIGN_OUT_STATE`; hier wird – nach dem Commit von `/` – die Sitzung geleert.
 * Dadurch sieht die `/accounts`-Guard-Route nie „anonym" und kann nicht auf
 * `/auth/start` (mit IdP-Weiterleitung) umleiten.
 *
 * `useLayoutEffect` läuft vor dem Paint: Die Kopfzeile wird sofort mit
 * „Anmelden" gezeichnet, ohne dass kurz die E-Mail erscheint.
 */
export function SignOutOnHome() {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut } = useSession();
  const started = useRef(false);

  const requested = location.pathname === HOME && isSignOutRequest(location.state);

  useLayoutEffect(() => {
    if (!requested || started.current) return;
    started.current = true;
    // Absicht entfernen, damit Reload/Back nicht erneut abmeldet.
    navigate(location.pathname, { replace: true, state: null });
    void signOut();
  }, [requested, navigate, signOut, location.pathname]);

  return null;
}
