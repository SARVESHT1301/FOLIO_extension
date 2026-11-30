import nodemailer from "nodemailer";

let cachedTransporter = null;
let transporterMode = "smtp";

async function getTransporter() {
  if (cachedTransporter) {
    return { transporter: cachedTransporter, mode: transporterMode };
  }

  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = process.env;

  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    transporterMode = "smtp";
    cachedTransporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT) || 587,
      secure: SMTP_SECURE === "true",
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
    return { transporter: cachedTransporter, mode: transporterMode };
  }

  // Fallback to zero-config Ethereal test inbox when SMTP env vars are not set
  const testAccount = await nodemailer.createTestAccount();
  transporterMode = "ethereal";
  cachedTransporter = nodemailer.createTransport({
    host: testAccount.smtp.host,
    port: testAccount.smtp.port,
    secure: testAccount.smtp.secure,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });
  return { transporter: cachedTransporter, mode: transporterMode };
}

async function sendMail({ to, subject, text, html }) {
  try {
    const { transporter, mode } = await getTransporter();
    const from =
      process.env.SMTP_FROM ||
      (process.env.SMTP_USER ? `"Folio Task Ledger" <${process.env.SMTP_USER}>` : '"Folio Task Ledger" <no-reply@folio.local>');

    const info = await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html,
    });

    const previewUrl = mode === "ethereal" ? nodemailer.getTestMessageUrl(info) : null;
    if (previewUrl) {
      console.log(`[MAILER] Ethereal preview for ${to}: ${previewUrl}`);
    } else {
      console.log(`[MAILER] Sent "${subject}" to ${to} (${info.messageId})`);
    }

    return { sent: true, mode, previewUrl };
  } catch (err) {
    console.error(`[MAILER] Failed to send "${subject}" to ${to}:`, err.message);
    return { sent: false, error: err.message, previewUrl: null };
  }
}

export async function sendWelcomeEmail({ to, name }) {
  const safeName = name || "there";
  return sendMail({
    to,
    subject: "Welcome to Folio — Your Account Is Ready",
    text: `Hi ${safeName},\n\nYour Folio Spatial Task Ledger account (${to}) has been created.\nAll your tasks and status notifications are synced securely with JWT authentication.\n\n— Folio`,
    html: `
      <div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#fffdf9;border:1px solid #e5e1d8;border-radius:16px;color:#171614;">
        <h2 style="font-family:Georgia,serif;font-weight:400;font-size:26px;margin:0 0 12px;">Welcome to Folio</h2>
        <p style="margin:0 0 12px;line-height:1.6;color:#5c5952;">Hi <strong style="color:#171614;">${safeName}</strong>,</p>
        <p style="margin:0 0 16px;line-height:1.6;color:#5c5952;">
          Your personal task ledger account (<strong>${to}</strong>) has been created. Your tasks and status alerts are stored in SQLite and protected by JWT authentication.
        </p>
        <p style="margin:0;font-size:12px;color:#8a867d;">Created at ${new Date().toUTCString()}</p>
      </div>
    `,
  });
}

export async function sendLoginEmail({ to, name, ip }) {
  const safeName = name || "there";
  const timeStr = new Date().toUTCString();
  return sendMail({
    to,
    subject: "Folio — New Sign-In Detected",
    text: `Hi ${safeName},\n\nYour Folio account (${to}) was just signed in at ${timeStr}${ip ? ` from ${ip}` : ""}.\nIf this wasn't you, please update your password immediately.\n\n— Folio`,
    html: `
      <div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#fffdf9;border:1px solid #e5e1d8;border-radius:16px;color:#171614;">
        <h2 style="font-family:Georgia,serif;font-weight:400;font-size:24px;margin:0 0 12px;">New Sign-In to Folio</h2>
        <p style="margin:0 0 12px;line-height:1.6;color:#5c5952;">Hi <strong style="color:#171614;">${safeName}</strong>,</p>
        <p style="margin:0 0 16px;line-height:1.6;color:#5c5952;">
          A new JWT session was issued for <strong>${to}</strong> at <strong>${timeStr}</strong>${ip ? ` (IP: <code>${ip}</code>)` : ""}.
        </p>
        <p style="margin:0;font-size:12px;color:#8a867d;">If this was you, no action is needed.</p>
      </div>
    `,
  });
}

export async function sendDeadlineReminderEmail({ to, name, taskTitle, dueAt, minutesLeft }) {
  const safeName = name || "there";
  const dueFormatted = new Date(dueAt).toLocaleString();
  const timingText =
    minutesLeft > 0
      ? `in about ${minutesLeft} minute${minutesLeft === 1 ? "" : "s"}`
      : "right now";

  return sendMail({
    to,
    subject: `Folio Reminder: "${taskTitle}" is due ${timingText}`,
    text: `Hi ${safeName},\n\nYour task "${taskTitle}" is due ${timingText} (${dueFormatted}).\n\n— Folio Task Ledger`,
    html: `
      <div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#fffdf9;border:1px solid #e5e1d8;border-radius:16px;color:#171614;">
        <h2 style="font-family:Georgia,serif;font-weight:400;font-size:24px;margin:0 0 12px;">Upcoming Task Deadline</h2>
        <p style="margin:0 0 12px;line-height:1.6;color:#5c5952;">Hi <strong style="color:#171614;">${safeName}</strong>,</p>
        <p style="margin:0 0 16px;line-height:1.6;color:#5c5952;">
          Your task <strong style="color:#171614;">"${taskTitle}"</strong> is due <strong>${timingText}</strong> (${dueFormatted}).
        </p>
        <p style="margin:0;font-size:12px;color:#8a867d;">Sent automatically by Folio Task Ledger.</p>
      </div>
    `,
  });
}

