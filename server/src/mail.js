// Sends email through any SMTP service (Gmail, Brevo, Mailgun, Resend…).
// Configure with SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM.
// Without them, emails are written to the server log instead, so nothing breaks.
import nodemailer from 'nodemailer';

const configured = !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const transport = configured ? nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
}) : null;

export const mailConfigured = configured;

export async function sendMail({ to, subject, text, html, attachments, headers }) {
  if (!transport) {
    console.log(`[mail not configured] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return false;
  }
  await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html, attachments, headers });
  return true;
}
