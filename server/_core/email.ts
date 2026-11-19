import { Resend } from "resend";

// Sends transactional email through Resend (https://resend.com).
// Local development without RESEND_API_KEY prints the message to the console
// instead, so sign-up can be tested without a sending account.

type OutgoingEmail = { to: string; subject: string; text: string; html: string };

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
