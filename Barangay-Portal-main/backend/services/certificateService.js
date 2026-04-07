const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const db = require("../db");

const { CERTIFICATES_DIR } = require("../config/paths");
const certificatesDir = CERTIFICATES_DIR;

/* =====================================================
   ENSURE DIRECTORY
===================================================== */
function ensureDirs() {
  if (!fs.existsSync(certificatesDir)) {
    fs.mkdirSync(certificatesDir, { recursive: true });
  }
}


/* =====================================================
   SAFE FILE NAME
===================================================== */
function safeName(input) {
  return String(input || "")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 120);
}


/* =====================================================
   GENERATE CERTIFICATE PDF
===================================================== */
async function generateCertificatePdf({
  referenceNo,
  request,
  resident,
  staff,
  certName,
  dateProcessed
}) {

  ensureDirs();

  const fileName = `${safeName(referenceNo)}-${Date.now()}.pdf`;
  const filePath = path.join(certificatesDir, fileName);

  //  DATE SAFETY FIX
  const issuedDate = dateProcessed
    ? new Date(dateProcessed)
    : new Date();

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 50, bottom: 50, left: 50, right: 50 }
    });

    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    doc.rect(36, 36, 523, 770).lineWidth(2).stroke("#2563eb");

    doc.fontSize(22).fillColor("#111827")
      .text("BARANGAY 424 ZONE 43", { align: "center" });

    doc.fontSize(12).fillColor("#6b7280")
      .text("Official Certificate", { align: "center" });

    doc.moveDown(2);

    doc.fontSize(18).fillColor("#2563eb")
      .text(certName || request.DocumentType || "Certificate", { align: "center" });

    doc.moveDown(2);

    doc.fontSize(12).fillColor("#111827")
      .text(`Reference No: ${referenceNo}`)
      .text(`Resident: ${resident.Firstname} ${resident.Middlename || ""} ${resident.Lastname}`)
      .text(`Address: ${resident.Address || "N/A"}`)
      .text(`Document Type: ${request.DocumentType}`)
      .text(`Purpose: ${request.Purpose}`)
      .text(`Date Issued: ${issuedDate.toLocaleDateString()}`);

    doc.moveDown(2);

    doc.text(
      "This certifies that the above-named resident has a duly processed request in the barangay records.",
      { align: "justify" }
    );

    doc.moveDown(4);

    doc.text("______________________________", { align: "right" });
    doc.text(`Signed by: ${staff?.FullName || "Barangay Staff"}`, { align: "right" });
   doc.text(`Position: ${staff?.RoleLabel || staff?.RoleName || "staff"}`, { align: "right" });

    doc.end();

    stream.on("finish", resolve);
    stream.on("error", reject);
  });

 return path.relative(path.join(__dirname, ".."), filePath).replace(/\\/g, "/");
}
/* =====================================================
   CREATE CERTIFICATE RECORD
===================================================== */
async function createCertificateRecord({
  conn = db,
  requestId,
  referenceNo,
  certName,
  description,
  staffId,
  filePath
}) {
  
  const [result] = await conn.query(
  `INSERT INTO certificates
   (RequestID, ReferenceNo, CertName, Description, SignedBy, FilePath, DateIssued)
   VALUES (?, ?, ?, ?, ?, ?, NOW())`,
  [requestId, referenceNo, certName, description || null, staffId || null, filePath]
);

  return result.insertId;
}


/* =====================================================
   GET CERTIFICATE BY REFERENCE
===================================================== */
async function getCertificateByReference(referenceNo) {
  const [rows] = await db.query(
    `SELECT FilePath FROM certificates WHERE ReferenceNo = ? LIMIT 1`,
    [referenceNo]
  );

   if (!rows || rows.length === 0) return null;

  return rows[0].FilePath;
}
/* =====================================================
   EXPORTS
===================================================== */

module.exports = {
  generateCertificatePdf,
  createCertificateRecord,
  getCertificateByReference 
};



