const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/auth");
const { sendEmail, emailShell } = require("../services/emailListener");
const { UPLOADS_DIR } = require("../config/paths"); // FIX 15

const router = express.Router();

/* =========================
   MULTER STORAGE (FIX 15)
========================= */
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, UPLOADS_DIR);
  },
  filename(req, file, cb) {
    const safe = String(file.originalname || "upload")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
      .replace(/\s+/g, "_");

    cb(null, `${Date.now()}-${safe}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const allowed = ["image/jpeg", "image/png", "application/pdf"];

    if (allowed.includes(file.mimetype)) {
      return cb(null, true);
    }

    cb(new Error("Invalid file type"));
  }
});

/* =========================
   GET RESIDENT PROFILE
========================= */
router.get(
  "/residents/me",
  authenticateToken,
  authorizeRoles(["resident"]),
  async (req, res, next) => {
    try {
      const [rows] = await db.query(
        `SELECT
          ResidentID,
          Firstname,
          Middlename,
          Lastname,
          Address,
          DateOfBirth,
          Gender,
          ContactNo,
          Email,
          DateRegistered,
          AccountStatus
         FROM residents
         WHERE ResidentID = ?
         LIMIT 1`,
        [req.user.id]
      );

      if (rows.length === 0) {
        return res.status(404).json({
          message: "Resident not found"
        });
      }

      return res.json(rows[0]);

    } catch (error) {
      next(error);
    }
  }
);

/* =========================
   GET RESIDENT REQUESTS
   FIX 16: NO FilePath
========================= */
router.get(
  "/resident-requests/:id",
  authenticateToken,
  async (req, res, next) => {
    try {
      const requestedId = Number(req.params.id);
      const role = String(req.user.role || "").toLowerCase();

      if (role === "resident" && requestedId !== Number(req.user.id)) {
        return res.status(403).json({
          message: "Forbidden"
        });
      }

      const [rows] = await db.query(
        `SELECT
          RequestID,
          ResidentID,
          DocumentType,
          Purpose,
          Status,
          DateSubmitted,
          ReferenceNo,
          ProcessedBy,
          DateProcessed
         FROM requests
         WHERE ResidentID = ?
         ORDER BY DateSubmitted DESC`,
        [requestedId]
      );

      return res.json(rows);

    } catch (error) {
      next(error);
    }
  }
);

/* =========================
   CREATE REQUEST
   FIX 6 + 7 + 15 + 16
========================= */
router.post(
  "/requests",
  authenticateToken,
  authorizeRoles(["resident"]),
  upload.single("file"),
  async (req, res, next) => {

    let conn;

    try {
      const residentId = Number(req.user.id);
      const documentType = String(req.body.documentType || "").trim();
      const purpose = String(req.body.purpose || "").trim();

      if (!documentType || !purpose) {
        if (req.file?.path) fs.unlinkSync(req.file.path);

        return res.status(400).json({
          message: "Document type and purpose are required"
        });
      }

      conn = await db.getConnection();
      await conn.beginTransaction();

      /* =========================
         GET RESIDENT
      ========================= */
      const [residentRows] = await conn.query(
        `SELECT ResidentID, Firstname, Email
         FROM residents
         WHERE ResidentID = ?
         LIMIT 1`,
        [residentId]
      );

      const resident = residentRows[0];

      if (!resident) {
        await conn.rollback();
        if (req.file?.path) fs.unlinkSync(req.file.path);

        return res.status(404).json({
          message: "Resident not found"
        });
      }

      /* =========================
         FIX 6 DUPLICATE CHECK
      ========================= */
      const [duplicateRows] = await conn.query(
        `SELECT RequestID
         FROM requests
         WHERE ResidentID = ?
         AND LOWER(TRIM(DocumentType)) = LOWER(TRIM(?))
         AND LOWER(TRIM(Purpose)) = LOWER(TRIM(?))
         AND Status = 'Pending'
         LIMIT 1`,
        [residentId, documentType, purpose]
      );

      if (duplicateRows.length > 0) {
        await conn.rollback();
        if (req.file?.path) fs.unlinkSync(req.file.path);

        return res.status(409).json({
          message: "Duplicate request detected"
        });
      }

      /* =========================
         FIX 15: STORE FILENAME ONLY
      ========================= */
      const fileName = req.file ? path.basename(req.file.path) : null;

      /* =========================
         INSERT REQUEST
      ========================= */
      const [insertResult] = await conn.query(
        `INSERT INTO requests
        (ResidentID, DocumentType, Purpose, Status, DateSubmitted, ReferenceNo, FilePath)
        VALUES (?, ?, ?, 'Pending', NOW(), ?, ?)`,
        [
          residentId,
          documentType,
          purpose,
          `TEMP-${Date.now()}`,
          fileName
        ]
      );

      const requestId = insertResult.insertId;

      const referenceNo = `BRGY-${new Date().getFullYear()}-${String(
        requestId
      ).padStart(4, "0")}`;

      await conn.query(
        `UPDATE requests
         SET ReferenceNo = ?
         WHERE RequestID = ?`,
        [referenceNo, requestId]
      );

      await conn.commit();

      /* =========================
         SEND EMAIL
      ========================= */
      await sendEmail({
        to: resident.Email,
        subject: "Barangay E-Docs - Request Submitted",

        html: emailShell({
          title: "Request Submitted",
          content: `
            <p>Hello <strong>${resident.Firstname}</strong>,</p>
            <p>Your request has been received.</p>

            <p><strong>Reference No:</strong> ${referenceNo}</p>
            <p><strong>Document:</strong> ${documentType}</p>
            <p><strong>Purpose:</strong> ${purpose}</p>
          `
        }),

        text: `Reference: ${referenceNo}
Document: ${documentType}
Purpose: ${purpose}`,

        requestId,
        referenceNo
      }).catch((err) =>
        console.warn("Request email failed:", err.message)
      );

      return res.status(201).json({
        message: "Request submitted successfully",
        reference: referenceNo,
        requestId
      });

    } catch (error) {

      if (conn) {
        try {
          await conn.rollback();
        } catch (e) {}
      }

      if (req.file?.path) {
        try {
          fs.unlinkSync(req.file.path);
        } catch (e) {}
      }

      next(error);

    } finally {
      if (conn) conn.release();
    }
  }
);

module.exports = router;