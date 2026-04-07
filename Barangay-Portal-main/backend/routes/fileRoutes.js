const express = require("express");
const path = require("path");
const fs = require("fs");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/auth");

const router = express.Router();
const { UPLOADS_DIR } = require("../config/paths");
/* =====================================================
   SECURE REQUEST FILE DOWNLOAD
   GET /api/staff/requests/:id/file
===================================================== */
router.get(
  "/staff/requests/:id/file",
  authenticateToken,
  authorizeRoles(["staff", "superadmin"]),
  async (req, res, next) => {
    try {
      const requestId = Number(req.params.id);

      if (!requestId || isNaN(requestId)) {
        return res.status(400).json({
          message: "Invalid request ID"
        });
      }

      /* =========================
         GET FILE PATH FROM DB
      ========================= */
      const [rows] = await db.query(
        `SELECT FilePath FROM requests WHERE RequestID = ? LIMIT 1`,
        [requestId]
      );

      if (rows.length === 0) {
        return res.status(404).json({
          message: "Request not found"
        });
      }

      const filePath = rows[0].FilePath;

      if (!filePath) {
        return res.status(404).json({
          message: "No file uploaded"
        });
      }

      /* =========================
         RESOLVE SAFE PATH
      ========================= */
      const uploadsDir = UPLOADS_DIR; 
      // Dito natin pinagsasama ang upload folder at ang filename/path
      const absolutePath = path.resolve(uploadsDir, filePath);
      /* =========================
         SECURITY CHECK
      ========================= */
      if (!absolutePath.startsWith(uploadsDir)) {
        return res.status(403).json({
          message: "Access denied"
        });
      }

      /* =========================
         FILE EXISTS CHECK
      ========================= */
      if (!fs.existsSync(absolutePath)) {
        return res.status(404).json({
          message: "File not found"
        });
      }

      /* =========================
         SEND FILE
      ========================= */
      return res.download(absolutePath);

    } catch (error) {
      next(error);
    }
  }
);

module.exports = router;