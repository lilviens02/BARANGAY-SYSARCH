const nodemailer = require("nodemailer");
const { simpleParser } = require("mailparser");
const imaps = require("imap-simple");
const db = require("../db");

let isPolling = false;

function makeTransporter() {
  if (!process.env.EMAIL || !process.env.EMAIL_PASS) return null;

  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.EMAIL,
      pass: process.env.EMAIL_PASS
    }
  });
}

async function logEmail({
  requestId = null,
  referenceNo = null,
  recipientEmail = null,
  subject,
  body,
  direction,
  status = "sent",
  ipAddress = null,
  userAgent = null
}) {
  await db.query(
    `INSERT INTO email_audit_logs
      (RequestID, ReferenceNo, RecipientEmail, Subject, Body, Direction, Status, IPAddress, UserAgent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [requestId, referenceNo, recipientEmail, subject, body, direction, status, ipAddress, userAgent]
  );
}

async function sendEmail({
  to,
  subject,
  html,
  text,
  requestId = null,
  referenceNo = null,
  ipAddress = null,
  userAgent = null
}) {
  const transporter = makeTransporter();

  const bodyForLog = "[REDACTED]";

  if (!transporter) {
    await logEmail({
      requestId,
      referenceNo,
      recipientEmail: to,
      subject,
      body: bodyForLog,
      direction: "outgoing",
      status: "queued",
      ipAddress,
      userAgent
    });
    return { queued: true };
  }

  try {
    const info = await transporter.sendMail({
      from: process.env.EMAIL,
      to,
      subject,
      text,
      html
    });

    await logEmail({
      requestId,
      referenceNo,
      recipientEmail: to,
      subject,
      body: bodyForLog,
      direction: "outgoing",
      status: "sent",
      ipAddress,
      userAgent
    });

    return { messageId: info.messageId, sent: true };
  } catch (error) {
    await logEmail({
      requestId,
      referenceNo,
      recipientEmail: to,
      subject,
      body: bodyForLog,
      direction: "outgoing",
      status: "failed",
      ipAddress,
      userAgent
    });
    throw error;
  }
}

function emailShell({ title, content }) {
  return `
    <div style="font-family: Arial, sans-serif; background:#f7f8fb; padding:24px;">
      <div style="max-width:640px; margin:0 auto; background:#fff; border-radius:14px; overflow:hidden; border:1px solid #e5e7eb;">
        <div style="background:#2563eb; color:#fff; padding:18px 24px;">
          <h2 style="margin:0;">Barangay E-Docs</h2>
          <p style="margin:6px 0 0; opacity:0.9;">Official barangay digital services</p>
        </div>
        <div style="padding:24px; color:#111827;">
          <h3 style="margin-top:0;">${title}</h3>
          ${content}
        </div>
        <div style="padding:16px 24px; background:#f9fafb; color:#6b7280; font-size:12px;">
          This is an automated message from Barangay E-Docs.
        </div>
      </div>
    </div>
  `;
}

async function startEmailListener() {
  const required = ["IMAP_HOST", "IMAP_PORT", "IMAP_USER", "IMAP_PASS"];
  const missing = required.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    console.log("Email listener disabled: missing IMAP settings");
    return;
  }

  const config = {
    imap: {
      user: process.env.IMAP_USER,
      password: process.env.IMAP_PASS,
      host: process.env.IMAP_HOST,
      port: Number(process.env.IMAP_PORT) || 993,
      tls: String(process.env.IMAP_TLS || "true").toLowerCase() === "true",
      authTimeout: 10000
    }
  };

  const intervalMs = Number(process.env.EMAIL_POLL_INTERVAL_MS) || 120000;

  const poll = async () => {
    if (isPolling) return;
    isPolling = true;

    let connection;

    try {
      connection = await imaps.connect(config);
      await connection.openBox("INBOX");

      // 🔧 CHANGED — limit to last 24 hours + unseen
      const searchCriteria = ["UNSEEN", ["SINCE", new Date(Date.now() - 86400000)]]; // ✅ ADDED

      const fetchOptions = {
        bodies: ["HEADER", "TEXT"],
        markSeen: true
      };

      const messages = await connection.search(searchCriteria, fetchOptions);

      for (const item of messages) {
        const raw = item.parts.map((part) => part.body).join("\n");
        const parsed = await simpleParser(raw);

        const subject = parsed.subject || "(no subject)";
        const body = parsed.text || parsed.html || "";
        const fromText = parsed.from?.text || "";
        const match = body.match(/BRGY-\d{4}-\d{4}/i) || subject.match(/BRGY-\d{4}-\d{4}/i);
        const referenceNo = match ? match[0].toUpperCase() : null;

        let requestId = null;
        if (referenceNo) {
          const [rows] = await db.query(
            "SELECT RequestID FROM requests WHERE ReferenceNo = ? LIMIT 1",
            [referenceNo]
          );
          requestId = rows[0]?.RequestID || null;
        }

        await db.query(
          `INSERT INTO email_audit_logs
            (RequestID, ReferenceNo, RecipientEmail, Subject, Body, Direction, Status, CreatedAt)
           VALUES (?, ?, ?, ?, ?, 'incoming', 'received', NOW())`,
          [requestId, referenceNo, fromText, subject, body]
        );

        if (requestId) {
          await db.query(
            `INSERT INTO messages (RequestID, Sender, Body, Timestamp)
             VALUES (?, ?, ?, NOW())`,
            [requestId, fromText || "resident", body]
          );
        }
      }
    } catch (error) {
      console.warn("Email poll error:", error.message);
    } finally {
      if (connection) {
        try {
          await connection.end();
        } catch {}
      }
      isPolling = false;
    }
  };

  await poll();
  setInterval(poll, intervalMs);
  console.log(`Email listener started. Polling every ${intervalMs}ms.`);
}

module.exports = {
  sendEmail,
  emailShell,
  logEmail,
  startEmailListener
};