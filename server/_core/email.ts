import { Resend } from "resend";

// Sends transactional email through Resend (https://resend.com).
// Local development without RESEND_API_KEY prints the message to the console
// instead, so sign-up can be tested without a sending account.

export type OutgoingEmail = { to: string; subject: string; text: string; html: string };

let client: Resend | null = null;

export async function sendEmail(message: OutgoingEmail): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("RESEND_API_KEY and EMAIL_FROM must be set in production");
    }
    console.log(`[email:dev] to=${message.to} subject="${message.subject}"\n${message.text}`);
    return;
  }

  client ??= new Resend(apiKey);
  const { error } = await client.emails.send({ from, ...message });
  if (error) {
    throw new Error(`Resend rejected the email: ${error.name}`);
  }
}

export async function sendAuthEmail(
  kind: "password reset" | "email verification",
  message: OutgoingEmail,
  deliver: (message: OutgoingEmail) => Promise<void> = sendEmail,
): Promise<void> {
  try {
    await deliver(message);
  } catch {
    // Provider errors can contain addresses or request details. Keep the server
    // log actionable without copying email content, links, tokens, or secrets.
    console.error(`[Auth] ${kind} email delivery failed`);
    throw new Error("Email delivery is temporarily unavailable. Please try again later.");
  }
}
