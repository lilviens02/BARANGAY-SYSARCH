const express = require("express");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/auth");

const router = express.Router();

router.get("/messages/:id", authenticateToken, authorizeRoles(["resident", "staff", "superadmin"]), async (req, res, next) => {
  try {
    const requestId = Number(req.params.id);
    if (!requestId) {
      return res.status(400).json({ message: "Invalid request ID" });
    }

    const role = String(req.user.role || "").toLowerCase();

    const [requestRows] = await db.query(
      `SELECT r.RequestID, r.ReferenceNo, r.ResidentID, r.DocumentType, r.Purpose, r.Status,
              res.Firstname, res.Middlename, res.Lastname, res.Email, res.Address
       FROM requests r
       INNER JOIN residents res ON res.ResidentID = r.ResidentID
       WHERE r.RequestID = ? LIMIT 1`,
      [requestId]
    );

    const request = requestRows[0];
    if (!request) {
      return res.status(404).json({ message: "Request not found" });
    }

    // SECURITY CHECK
    if (role === "resident" && Number(request.ResidentID) !== Number(req.user.id)) {
      return res.status(403).json({ message: "Access denied" });
    }

    // 1. MESSAGES QUERY 
    const [messages] = await db.query(
      `SELECT MessageID, RequestID, Sender, Body, Timestamp
       FROM messages
       WHERE RequestID = ?
       ORDER BY Timestamp ASC`,
      [requestId]
    );

    const [emailLogs] = await db.query(
      `SELECT EmailLogID, RequestID, ReferenceNo, RecipientEmail, Subject, Body, Direction, Status, CreatedAt
       FROM email_audit_logs
       WHERE RequestID = ?
       ORDER BY CreatedAt ASC`,
      [requestId]
    );

    // 2. Filter Safe Logs (Tanggal ang Body at RecipientEmail)
    const safeLogs = emailLogs.map(log => ({
      EmailLogID: log.EmailLogID,
      Subject: log.Subject,
      Direction: log.Direction,
      Status: log.Status,
      CreatedAt: log.CreatedAt
    }));

    // 3. SEND RESPONSE
    return res.json({ 
      request, 
      messages, 
      emailLogs: safeLogs 
    });

  } catch (error) {
    next(error);
  }
});

module.exports = router;
