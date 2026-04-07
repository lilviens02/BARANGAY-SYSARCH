
// wala na ito binura kona kasi duplicate na sa staffRoutes.js
const express = require("express");
const fs = require("fs");
const path = require("path");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/auth");
const { generateCertificatePdf } = require("../services/certificateService");
const { CERTIFICATES_DIR } = require("../config/paths"); // Idagdag ito


const router = express.Router();


function toAbsolute(filePath) {
  if (!filePath) return null;
  if (path.isAbsolute(filePath)) return filePath;
  return path.join(__dirname, "..", filePath);
}



router.get("/certificates/:id", authenticateToken, authorizeRoles(["staff", "superadmin"]), async (req, res, next) => {
  try {
    // 1. Siguraduhin na string at trimmed ang ID (Reference Number)
    const id = String(req.params.id).trim();

    const [rows] = await db.query(
      `SELECT 
        c.CertID, c.RequestID, c.ReferenceNo, c.CertName, c.Description, c.DateIssued, c.SignedBy, c.FilePath,
        r.RequestID AS ReqRequestID, r.ResidentID, r.DocumentType, r.Purpose, r.Status,
        res.Firstname, res.Middlename, res.Lastname, res.Address, res.Email
       FROM certificates c
       INNER JOIN requests r ON r.RequestID = c.RequestID
       INNER JOIN residents res ON res.ResidentID = r.ResidentID
       WHERE c.ReferenceNo = ? 
       LIMIT 1`, 
      [id] // Isang 'id' nalang ang ipapasa natin dito
    );

    const cert = rows[0];
    if (!cert) {
      return res.status(404).json({ message: "Certificate not found" });
    }

    return res.json({
      CertID: cert.CertID,
      RequestID: cert.RequestID,
      ReferenceNo: cert.ReferenceNo,
      CertName: cert.CertName,
      Description: cert.Description,
      DateIssued: cert.DateIssued,
      SignedBy: cert.SignedBy,
      Status: cert.Status,
      Firstname: cert.Firstname,
      Middlename: cert.Middlename,
      Lastname: cert.Lastname,
      Address: cert.Address,
      Email: cert.Email,
      DocumentType: cert.DocumentType,
      Purpose: cert.Purpose
    });
  } catch (error) {
    next(error);
  }
});



router.get(
  "/certificates/download/:referenceNo",
  authenticateToken,
  authorizeRoles(["staff", "superadmin"]), // <--- BINAGO NI SIR: Dinagdag itong role check
  async (req, res, next) => {
    try {
      const referenceNo = String(req.params.referenceNo || "").trim();
      if (!referenceNo) {
        return res.status(400).json({ message: "Reference number is required" });
      }


      const [rows] = await db.query(
        `SELECT c.*, r.DocumentType, r.Purpose, r.Status,
                res.Firstname, res.Middlename, res.Lastname, res.Address, res.Email
         FROM certificates c
         INNER JOIN requests r ON r.RequestID = c.RequestID
         INNER JOIN residents res ON res.ResidentID = r.ResidentID
         WHERE c.ReferenceNo = ? LIMIT 1`,
        [referenceNo]
      );


      let cert = rows[0];
      if (!cert) {
        return res.status(404).json({ message: "Certificate not found" });
      }


      const absPath = toAbsolute(cert.FilePath);
      if (!absPath || !fs.existsSync(absPath)) {
        const [staffRows] = await db.query(
          `SELECT s.*, r.RoleName AS RoleLabel
           FROM barangay_staff s
           LEFT JOIN roles r ON r.RoleID = s.RoleID
           WHERE s.StaffID = ? LIMIT 1`,
          [cert.SignedBy]
        );
        const staff = staffRows[0] || null;

const relativePath = await generateCertificatePdf({
  referenceNo: cert.ReferenceNo,
  request: cert,
  resident: cert,
  staff,
  certName: cert.CertName,
  dateProcessed: cert.DateIssued
});

await db.query(
  "UPDATE certificates SET FilePath = ? WHERE CertID = ?",
  [relativePath, cert.CertID]
);

cert.FilePath = relativePath;

   }  

      const finalPath = toAbsolute(cert.FilePath);
      return res.download(finalPath, `${referenceNo}.pdf`);
    } catch (error) {
      next(error);
    }
  }
);


module.exports = router;
