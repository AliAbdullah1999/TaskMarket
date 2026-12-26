import nodemailer, { type Transporter } from "nodemailer";
import { APP_NAME, SUPPORT_EMAIL } from "./constants";

export type EmailMessage = { to: string; subject: string; text: string };

/** Messages "sent" while running the test suite, so tests can assert on them. */
export const testOutbox: EmailMessage[] = [];

/**
 * Absolute URL for a path, for links in emails, the sitemap and robots.txt.
 * Set APP_URL in production; on Vercel the project's production domain is used when it is not set.
 */
export function appUrl(path = "/") {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = (process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")).replace(/\/+$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Two ways to send, chosen by which variables are set:
 * - SMTP (SMTP_USER + SMTP_PASS): any mailbox, including Gmail with an app password.
 *   Simple to set up and fine for demos and low volume.
 * - Resend (RESEND_API_KEY + EMAIL_FROM): a sending service for a verified domain.
 */
function provider(): "smtp" | "resend" | null {
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return "smtp";
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return "resend";
  return null;
}

export function emailConfigured() {
  return provider() !== null;
}

let smtp: Transporter | undefined;

function smtpTransport() {
  const port = Number(process.env.SMTP_PORT || 465);
  smtp ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10_000,
    socketTimeout: 10_000,
  });
  return smtp;
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const URL_PATTERN = /https?:\/\/[^\s<>"]+/g;

/**
 * The branded HTML version of a plain-text email. The text stays the source: every message is
 * written once as text and this only dresses it, so the two versions cannot say different
 * things. A paragraph that is only a link becomes a button, and one that is only a code of
 * 6 to 8 digits is set large. Everything else is escaped and shown as written.
 */
export function emailHtml(subject: string, text: string) {
  const navy = "#12294A";
  const blue = "#1D5FB4";
  const blocks = text.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean).map((block) => {
    if (/^https?:\/\/\S+$/.test(block)) {
      const href = escapeHtml(block);
      return `<p style="margin:0 0 8px"><a href="${href}" style="display:inline-block;background:${blue};color:#ffffff;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:8px">Open link</a></p><p style="margin:0 0 18px;font-size:12px;line-height:18px;color:#5F6F84;word-break:break-all">${href}</p>`;
    }
    if (/^\d{6,8}$/.test(block)) return `<p style="margin:0 0 18px;font-family:Consolas,'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:${navy};background:#EAF2FC;border-radius:10px;padding:16px;text-align:center">${block}</p>`;
    const body = escapeHtml(block).replace(URL_PATTERN, (url) => `<a href="${url}" style="color:${blue}">${url}</a>`).replace(/\n/g, "<br>");
    return `<p style="margin:0 0 18px">${body}</p>`;
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:0;background:#F3F6FB;font-family:Inter,'Segoe UI',Arial,sans-serif;color:#1F2A3A"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6FB;padding:24px 12px"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #E3E9F2;border-radius:14px;overflow:hidden"><tr><td style="background:${navy};padding:18px 28px;color:#ffffff;font-size:18px;font-weight:700">${escapeHtml(APP_NAME)}</td></tr><tr><td style="padding:28px 28px 10px;font-size:15px;line-height:24px"><h1 style="margin:0 0 18px;font-size:20px;line-height:28px;color:${navy}">${escapeHtml(subject)}</h1>${blocks.join("")}</td></tr><tr><td style="padding:16px 28px 22px;border-top:1px solid #E3E9F2;font-size:12px;line-height:18px;color:#5F6F84">Skills first. Connect directly.${SUPPORT_EMAIL ? `<br>Need help? <a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:${blue}">${escapeHtml(SUPPORT_EMAIL)}</a>` : ""}</td></tr></table></td></tr></table></body></html>`;
}

async function sendWithResend(message: EmailMessage, html: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [message.to], subject: message.subject, text: message.text, html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Resend responded with status ${response.status}`);
}

let warnedUnconfigured = false;

/**
 * Sends a transactional email: the plain text, with the branded HTML version of the same text beside it.
 * - Never throws: a mail outage must not fail the action that triggered it. Returns whether it was sent.
 * - Tests collect messages in `testOutbox`. Development without a provider prints the
 *   message to the server console, so sign-in links can be followed locally.
 * - Production without a provider drops the message (links are never logged) and warns once.
 */
export async function sendEmail(input: EmailMessage): Promise<boolean> {
  const message = { ...input, text: `${input.text}\n\n— ${APP_NAME}${SUPPORT_EMAIL ? `\nNeed help? ${SUPPORT_EMAIL}` : ""}` };
  if (process.env.NODE_ENV === "test") {
    testOutbox.push(message);
    return true;
  }
  const via = provider();
  if (!via) {
    if (process.env.NODE_ENV === "production") {
      if (!warnedUnconfigured) console.warn("[email] No email provider is configured (SMTP_USER/SMTP_PASS or RESEND_API_KEY/EMAIL_FROM); emails are not being sent.");
      warnedUnconfigured = true;
    } else {
      console.info(`[email] (not sent: no provider configured)\nTo: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`);
    }
    return false;
  }
  // The HTML is made from the member-facing text only; the plain version keeps its own sign-off.
  const html = emailHtml(input.subject, input.text);
  try {
    if (via === "smtp") {
      await smtpTransport().sendMail({
        from: process.env.EMAIL_FROM || `${APP_NAME} <${process.env.SMTP_USER}>`,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html,
      });
    } else {
      await sendWithResend(message, html);
    }
    return true;
  } catch (error) {
    console.error(`[email] could not send "${message.subject}" via ${via}`, error instanceof Error ? error.message : error);
    return false;
  }
}
