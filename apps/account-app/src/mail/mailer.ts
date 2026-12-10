/**
 * Mailversand (Spezifikation 9): `worker-mailer` über `cloudflare:sockets`
 * (Port 465, implizites TLS, `authType: "plain"`).
 *
 * Ohne SMTP-Passwort oder mit `MAIL_DELIVERY = "log"` wird nichts versendet,
 * sondern die vollständige Mail protokolliert. Ein harter SMTP-Fehler wird als
 * `MailError` weitergereicht; der Aufrufer antwortet dann `503 mail_unavailable`.
 */
import type { AccountConfig } from "../config";
import type { RenderedMail } from "./templates";

export class MailError extends Error {
  constructor(message = "mail delivery failed") {
    super(message);
    this.name = "MailError";
  }
}

export interface MailMessage extends RenderedMail {
  to: string;
}

export interface MailResult {
  delivery: "smtp" | "log";
}

export type LogSink = (line: string) => void;

export async function deliverMail(
  config: AccountConfig,
  password: string,
  message: MailMessage,
  log: LogSink = () => {},
): Promise<MailResult> {
  if (config.mailDelivery === "log" || password === "") {
    if (config.mailDelivery === "smtp" && password === "") {
      log("mail: ACCOUNT_EMAIL_ACCOUNT_PWD is not configured, falling back to log delivery");
    }

    log(
      `mail(log) to=${message.to} subject=${JSON.stringify(message.subject)}\n---\n${message.text}\n---`,
    );

    return { delivery: "log" };
  }

  try {
    /* Dynamischer Import: `worker-mailer` zieht `cloudflare:sockets` und wird
     * nur geladen, wenn wirklich SMTP versendet wird (Tests und `log`-Modus
     * kommen ohne die Workers-Runtime aus). */
    const { WorkerMailer } = await import("worker-mailer");

    await WorkerMailer.send(
      {
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        authType: "plain",
        credentials: { username: config.smtpUser, password },
      },
      {
        from: { name: config.mailFromName, email: config.mailFrom },
        to: { email: message.to },
        subject: message.subject,
        text: message.text,
        html: message.html,
      },
    );

    return { delivery: "smtp" };
  } catch (error) {
    const reason = error instanceof Error ? error.name : "unknown";
    /* Kein PII im Log: nur Ziel-Server, Port und Fehlerklasse. */
    log(`mail(smtp) failed host=${config.smtpHost} port=${config.smtpPort} reason=${reason}`);
    throw new MailError();
  }
}
