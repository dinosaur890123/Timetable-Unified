/**
 * Three short emails in ink on cream. Nothing in them comes from whoever filled in the form, because a sign-up can be
 * made with anybody's address and a name can be made to say anything.
 */

export type Email = { subject: string; text: string; html: string };

type Content = { subject: string; heading: string; body: string[]; button: { label: string; url: string }; after: string };

export const verifyEmail = (url: string) =>
  compose({
    subject: "Confirm your email for Synchron",
    heading: "Confirm your email",
    body: ["Open this on the device you signed up with and you'll go straight in. Anywhere else, you'll be asked for your password first."],
    button: { label: "Confirm email", url },
    after: "The link works for 24 hours. If you didn't sign up for Synchron, ignore this and nothing will happen.",
  });

export const resetEmail = (url: string) =>
  compose({
    subject: "Reset your Synchron password",
    heading: "Choose a new password",
    body: ["Once you've chosen it, you'll be signed out everywhere else."],
    button: { label: "Choose a password", url },
    after: "The link works once, for 30 minutes. If you didn't ask for this, ignore it and your password stays the same.",
  });

export const signUpNoticeEmail = (site: string) =>
  compose({
    subject: "You already have a Synchron account",
    heading: "You already have an account",
    body: ["Someone just tried to sign up to Synchron with this email address. If it was you, sign in instead. You can reset your password there if you've forgotten it."],
    button: { label: "Sign in", url: `${site}/sign-in` },
    after: "If it wasn't you, there's nothing to do. Nobody has got into your account.",
  });

const compose = ({ subject, heading, body, button, after }: Content): Email => ({
  subject,
  text: [heading, ...body, `${button.label}: ${button.url}`, after, "Synchron"].join("\n\n"),
  html: page(heading, body, button, after),
});

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const INK = "#1c1a17";
const SOFT = "#6b645a";
const CREAM = "#f6f1e7";
const PAPER = "#fffdf8";
const LINE = "#e6decf";

const paragraph = (text: string, style = "") => `<p style="margin:0 0 16px;font:400 16px/1.55 ${FONT};color:${INK};${style}">${escape(text)}</p>`;

// Tables and inline styles, because that's what email clients agree on. The row of dots is text, so there's nothing to load.
const page = (heading: string, body: string[], button: Content["button"], after: string) => `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escape(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${CREAM};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;">
<tr><td style="padding:0 4px 20px;font:600 15px/1 ${FONT};color:${INK};letter-spacing:-0.01em;">Synchron<span style="color:${SOFT};letter-spacing:3px;" aria-hidden="true">&nbsp;&middot;&middot;&middot;&middot;&middot;</span></td></tr>
<tr><td style="background:${PAPER};border:1px solid ${LINE};border-radius:16px;padding:32px 28px 16px;">
<h1 style="margin:0 0 12px;font:600 24px/1.25 ${FONT};letter-spacing:-0.02em;color:${INK};">${escape(heading)}</h1>
${body.map((text) => paragraph(text)).join("\n")}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="background:${INK};border-radius:999px;">
<a href="${escape(button.url)}" style="display:inline-block;padding:13px 24px;font:600 16px/1 ${FONT};color:${PAPER};text-decoration:none;">${escape(button.label)}</a>
</td></tr></table>
${paragraph(after, `font-size:14px;color:${SOFT};`)}
</td></tr>
<tr><td style="padding:20px 4px 0;font:400 13px/1.5 ${FONT};color:${SOFT};">Button not working? Copy this into your browser:<br><a href="${escape(button.url)}" style="color:${SOFT};word-break:break-all;">${escape(button.url)}</a></td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
