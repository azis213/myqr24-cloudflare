/**
 * Mail-Templates (Spezifikation 9.3): deutsch, Text und HTML, ohne
 * Tracking-Pixel und ohne externe Assets.
 */
export interface RenderedMail {
  subject: string;
  text: string;
  html: string;
}

export interface VerificationMailInput {
  siteName: string;
  verifyUrl: string;
  ttlHours: number;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderVerificationMail(input: VerificationMailInput): RenderedMail {
  const subject = "Bitte bestätige deine E-Mail-Adresse";
  const link = input.verifyUrl;

  const text = [
    `Willkommen bei ${input.siteName}.`,
    "",
    "Bitte bestätige deine E-Mail-Adresse über diesen Link:",
    link,
    "",
    `Der Link ist ${input.ttlHours} Stunden gültig und kann nur einmal verwendet werden.`,
    "",
    "Wenn du dich nicht registriert hast, ignoriere diese Nachricht.",
  ].join("\n");

  const html = [
    "<!doctype html><html lang=\"de\"><body style=\"margin:0;padding:24px;background:#f5f6f8;font-family:system-ui,sans-serif;color:#1d2330\">",
    `<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px">`,
    `<h1 style="margin:0 0 12px;font-size:20px">Willkommen bei ${escapeHtml(input.siteName)}</h1>`,
    "<p style=\"margin:0 0 16px;line-height:1.5\">Bitte bestätige deine E-Mail-Adresse.</p>",
    `<p style="margin:0 0 20px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#1a56db;color:#ffffff;text-decoration:none">E-Mail-Adresse bestätigen</a></p>`,
    `<p style="margin:0 0 8px;font-size:13px;color:#5b6473;line-height:1.5">Der Link ist ${input.ttlHours} Stunden gültig und kann nur einmal verwendet werden.</p>`,
    "<p style=\"margin:0;font-size:13px;color:#5b6473;line-height:1.5\">Wenn du dich nicht registriert hast, ignoriere diese Nachricht.</p>",
    "</div></body></html>",
  ].join("");

  return { subject, text, html };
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
