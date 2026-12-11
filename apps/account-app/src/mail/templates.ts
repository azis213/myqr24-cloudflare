/**
 * Mail-Templates (Spezifikation 9.3): deutsch, Text und HTML, ohne
 * Tracking-Pixel und ohne externe Assets.
 */
export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

export interface ActivationMailInput {
  siteName: string;
  email: string;
  activateUrl: string;
  ttlHours: number;
}

/**
 * Aktivierungsmail (Spezifikation 9.3). Sie ist der einzige Weg, ein Konto
 * anzulegen: erst der Klick auf den Link aktiviert die Adresse und öffnet das
 * Formular für das Passwort. Deshalb enthält sie neben dem Link die typischen
 * Hinweise zu Gültigkeit und zum Fall „nicht selbst angefordert“.
 */
export function renderActivationMail(input: ActivationMailInput): RenderedMail {
  const subject = `Aktiviere dein ${input.siteName}-Konto`;
  const link = input.activateUrl;

  const text = [
    "Hallo,",
    "",
    `du hast für ${input.siteName} ein Konto mit dieser E-Mail-Adresse angelegt.`,
    "Bitte bestätige deine E-Mail-Adresse und lege dabei dein Passwort fest:",
    "",
    link,
    "",
    `Der Link ist ${input.ttlHours} Stunden gültig und kann nur einmal verwendet werden.`,
    "Erst nach dem Absenden des Formulars ist dein Konto aktiv und für die Anmeldung freigeschaltet.",
    "",
    "Wenn du diese Registrierung nicht angefordert hast, ignoriere diese E-Mail.",
    "Es wird dann kein Konto aktiviert. Sollte sich jemand mit deiner Adresse",
    "angemeldet haben, ist keine weitere Aktion nötig – der Zugang bleibt gesperrt.",
    "",
    "Du erhältst diese Nachricht, weil diese Adresse für ein Konto bei",
    `${input.siteName} eingetragen wurde.`,
  ].join("\n");

  const html = [
    "<!doctype html><html lang=\"de\"><body style=\"margin:0;padding:24px;background:#f5f6f8;font-family:system-ui,sans-serif;color:#1d2330\">",
    "<div style=\"max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px\">",
    `<h1 style=\"margin:0 0 12px;font-size:20px\">Willkommen bei ${escapeHtml(input.siteName)}</h1>`,
    `<p style=\"margin:0 0 12px;line-height:1.5\">Du hast für ${escapeHtml(input.siteName)} ein Konto mit dieser E-Mail-Adresse angelegt. Bitte bestätige deine E-Mail-Adresse und lege dabei dein Passwort fest.</p>`,
    `<p style=\"margin:0 0 20px\"><a href=\"${escapeHtml(link)}\" style=\"display:inline-block;padding:10px 18px;border-radius:8px;background:#1a56db;color:#ffffff;text-decoration:none\">Konto aktivieren</a></p>`,
    `<p style=\"margin:0 0 8px;font-size:13px;color:#5b6473;line-height:1.5\">Der Link ist ${input.ttlHours} Stunden gültig und kann nur einmal verwendet werden. Erst nach dem Absenden des Formulars ist dein Konto aktiv und für die Anmeldung freigeschaltet.</p>`,
    "<p style=\"margin:0 0 8px;font-size:13px;color:#5b6473;line-height:1.5\">Wenn du diese Registrierung nicht angefordert hast, ignoriere diese E-Mail. Es wird dann kein Konto aktiviert.</p>",
    `<p style=\"margin:0;font-size:13px;color:#5b6473;line-height:1.5\">Du erhältst diese Nachricht, weil diese Adresse für ein Konto bei ${escapeHtml(input.siteName)} eingetragen wurde.</p>`,
    "</div></body></html>",
  ].join("");

  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface AccountExistsMailInput {
  siteName: string;
  loginUrl: string;
}

export function renderAccountExistsMail(input: AccountExistsMailInput): RenderedMail {
  const subject = "Dein Konto existiert bereits";

  const text = [
    `Für diese E-Mail-Adresse existiert bereits ein ${input.siteName}-Konto in dieser Region.`,
    "",
    "Du kannst dich jederzeit anmelden:",
    input.loginUrl,
    "",
    "Falls du dein Passwort vergessen hast, wende dich bitte an den Support.",
  ].join("\n");

  const html = [
    "<!doctype html><html lang=\"de\"><body style=\"margin:0;padding:24px;background:#f5f6f8;font-family:system-ui,sans-serif;color:#1d2330\">",
    `<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px">`,
    `<h1 style="margin:0 0 12px;font-size:20px">Konto bereits vorhanden</h1>`,
    `<p style="margin:0 0 16px;line-height:1.5">Für diese E-Mail-Adresse existiert bereits ein ${escapeHtml(input.siteName)}-Konto in dieser Region.</p>`,
    `<p style="margin:0 0 20px"><a href="${escapeHtml(input.loginUrl)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#1a56db;color:#ffffff;text-decoration:none">Zur Anmeldung</a></p>`,
    "<p style=\"margin:0;font-size:13px;color:#5b6473;line-height:1.5\">Falls du dein Passwort vergessen hast, wende dich bitte an den Support.</p>",
    "</div></body></html>",
  ].join("");

  return { subject, text, html };
}
