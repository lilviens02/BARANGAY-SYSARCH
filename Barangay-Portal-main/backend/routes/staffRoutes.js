const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/auth");
const { sendEmail, emailShell } = require("../services/emailListener");
//const { generateCertificatePdf, createCertificateRecord } = require("../services/certificateService");
const { generateCertificatePdf, createCertificateRecord, getCertificateByReference } = require("../services/certificateService");

const path = require("path");
const fs = require("fs");


const router = express.Router();
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// NEW ROUTE: GET ALL REQUESTS WITH FILTERS (FR3 - Admin dashboard viewing)
router.get("/requests", authenticateToken, authorizeRoles(["staff", "superadmin"]), async (req, res, next) => {
  try {

    const search = String(req.query.search || "").trim();
    const status = String(req.query.status || "").trim();

   const dateFrom = String(req.query.dateFrom || "").trim();
const dateTo = String(req.query.dateTo || "").trim();

if (dateFrom && isNaN(Date.parse(dateFrom))) {
  return res.status(400).json({ message: "Invalid dateFrom" });
}

if (dateTo && isNaN(Date.parse(dateTo))) {
  return res.status(400).json({ message: "Invalid dateTo" });
}

    const allowedStatus = ["Pending", "Approved", "Rejected"];


    if (status && !allowedStatus.includes(status)) {
      return res.status(400).json({
        message: "Invalid status filter"
      });
    }

    /* =========================
       PAGINATION VALUES
    ========================= */
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const offset = (page - 1) * limit;

    const params = [];
    const where = [];

    // Filter by Status if provided
    if (status) {
      where.push("r.Status = ?");
      params.push(status);
    }

    // Filter by Date Range if provided
if (dateFrom) {
  where.push("r.DateSubmitted >= ?");
  params.push(`${dateFrom} 00:00:00`);
}
// Note: dateTo should include the entire day, so we can use <= with the provided date
if (dateTo) {
  where.push("r.DateSubmitted <= ?");
  params.push(`${dateTo} 23:59:59`);
}

    // Search across multiple fields
    if (search) {
      where.push(`(
        r.ReferenceNo LIKE ?
        OR r.DocumentType LIKE ?
        OR r.Purpose LIKE ?
        OR CONCAT(res.Firstname, ' ', COALESCE(res.Middlename, ''), ' ', res.Lastname) LIKE ?
        OR res.Email LIKE ?
      )`);
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }


    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";


    /* =========================
       TOTAL COUNT
    ========================= */
    const [countRows] = await db.query(
      `
        SELECT COUNT(*) AS total
        FROM requests r
        INNER JOIN residents res ON res.ResidentID = r.ResidentID
        ${whereSql}
      `,
      params
    );


    const total = Number(countRows[0]?.total || 0);


    /* =========================
       GET DATA (LIMITED ONLY)
    ========================= */
    const [rows] = await db.query(
      `
        SELECT
          r.RequestID,
          r.ResidentID,
          r.DocumentType,
          r.Purpose,
          r.Status,
          r.DateSubmitted,
          r.ReferenceNo,
          r.ProcessedBy,
          r.DateProcessed,
          res.Firstname,
          res.Middlename,
          res.Lastname,
          res.Email,
          res.Address,
          res.ContactNo
        FROM requests r
        INNER JOIN residents res ON res.ResidentID = r.ResidentID
        ${whereSql}
        ORDER BY r.DateSubmitted DESC
        LIMIT ? OFFSET ?
      `,
      [...params, limit, offset]
    );


    /* =========================
       RESPONSE
    ========================= */
    return res.json({
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      data: rows
    });
  } catch (error) {
    next(error);
  }
});


/* =====================================================
  GET SINGLE REQUEST DETAILS
   ===================================================== */
router.get(
  "/requests/:id",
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
         GET FULL REQUEST DETAILS
      ========================= */
      const [rows] = await db.query(
        `SELECT
          r.RequestID,
          r.ResidentID,
          r.DocumentType,
          r.Purpose,
          r.Status,
          r.DateSubmitted,
          r.ReferenceNo,
          r.DateProcessed,
          r.ProcessedBy,


          res.Firstname,
          res.Middlename,
          res.Lastname,
          res.Email,
          res.ContactNo,
          res.Address,
          res.Gender,
          res.DateOfBirth


         FROM requests r
         JOIN residents res ON r.ResidentID = res.ResidentID
         WHERE r.RequestID = ?
         LIMIT 1`,
        [requestId]
      );


      if (rows.length === 0) {
        return res.status(404).json({
          message: "Request not found"
        });
      }


      return res.json(rows[0]);
    } catch (error) {
      next(error);
    }
  }
);



// NEW ROUTE: APPROVE REQUEST (FR3 - Approve + generate certificate + notify)
router.post("/requests/:id/approve", authenticateToken, authorizeRoles(["staff", "superadmin"]), async (req, res, next) => {
 const conn = await db.getConnection();
if (!conn) {
  return res.status(500).json({ message: "Database connection failed" });
}
  let fileName = null;
  let transactionStarted = false;
  
  let committed = false;

  try {
    const requestId = Number(req.params.id);
  
    if (!req.user || !req.user.id) {
  return res.status(401).json({ message: "Unauthorized" });
}
  const staffId = Number(req.user.id);

    if (!requestId || isNaN(requestId)) {
      return res.status(400).json({ message: "Invalid request ID" });
    }
    
  

    await conn.beginTransaction();
    transactionStarted = true;

    const [requestRows] = await conn.query(
      `SELECT r.*, res.Firstname, res.Middlename, res.Lastname, res.Address, res.Email, res.ContactNo, res.Gender, res.DateOfBirth
       FROM requests r
       INNER JOIN residents res ON res.ResidentID = r.ResidentID
       WHERE r.RequestID = ? LIMIT 1`,
      [requestId]
    );

    const request = requestRows[0];
    if (!request) {
      await conn.rollback();
      return res.status(404).json({ message: "Request not found" });
    }

    if (request.Status !== "Pending") {
      await conn.rollback();
      return res.status(400).json({ message: "Only pending requests can be approved" });
    }

    const [staffRows] = await conn.query(
      `SELECT s.*, r.RoleName AS RoleLabel
       FROM barangay_staff s
       LEFT JOIN roles r ON r.RoleID = s.RoleID
       WHERE s.StaffID = ? LIMIT 1`,
      [staffId]
    );

    const staff = staffRows[0];
    if (!staff) {
      await conn.rollback();
      return res.status(404).json({ message: "Staff not found" });
    }

    //  SAFETY CHECK: Ensure reference number exists and is valid
const referenceNo = String(request.ReferenceNo).trim().toUpperCase();

if (!referenceNo) {
  await conn.rollback();
  return res.status(500).json({ message: "Missing reference number" });
}

if (!/^[A-Za-z0-9-]+$/.test(referenceNo)) {
  await conn.rollback();
  return res.status(400).json({ message: "Invalid reference number format" });
}
    const certName = `Certificate of ${request.DocumentType}`;

    await conn.query(
      `UPDATE requests
       SET Status = 'Approved',
           ProcessedBy = ?,
           DateProcessed = NOW()
       WHERE RequestID = ?`,
      [staffId, requestId]
    );
 

   // Use current time (since we already updated NOW())
const dateProcessed = new Date();

    await conn.query(
      `INSERT INTO request_logs (RequestID, StaffID, Status, ActionDate)
       VALUES (?, ?, 'Approved', NOW())`,
      [requestId, staffId]
    );

    fileName = await generateCertificatePdf({
      referenceNo,
      request,
      resident: request,
      staff,
      certName,
      dateProcessed
    });


  if (!fileName || typeof fileName !== "string") {
  throw new Error("Invalid file generated");
}

  if (fileName.includes("..")) {
  throw new Error("Invalid file path");
}

const relativePath = fileName;



    await createCertificateRecord({
      conn,
      requestId,
      referenceNo,
      certName,
      description: request.Purpose,
      staffId,
      filePath: relativePath
    });

    await conn.commit();
    committed = true;

// SEND NOTIFICATION EMAIL TO RESIDENT
   setImmediate(() => { sendEmail({
    to: request.Email,
    subject: "Barangay E-Docs - Request Approved",
    html: emailShell({
      title: "Request Approved",
      content: `
        <p>Hello <strong>${escapeHtml(request.Firstname)}</strong>,</p>
        <p>Your request <strong>${escapeHtml(referenceNo)}</strong> has been approved.</p>
        <p>You may now print your certificate.</p>
      `
    }),
    text: `Hello ${request.Firstname}, your request ${referenceNo} has been approved.`,
    requestId,
    referenceNo
  }).catch(err => console.warn("Approval email failed:", err.message));
});

    return res.json({
      message: "Request approved and certificate generated"
    });
  } catch (error) {
    if (transactionStarted && !committed) {
      await conn.rollback();
    }

  if (fileName && typeof fileName === "string") {
  const fullPath = path.resolve(__dirname, "..", fileName);

  if (fullPath.startsWith(path.resolve(__dirname, "..")) && fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

    next(error);
  } finally {
    conn.release();
  }
});



// 🔐 OWNER CHECK (Future Security - FR6)
// TODO: Add owner validation if residents are allowed to access this route
// Currently safe because only staff/superadmin can access

// NEW ROUTE: SECURE CERTIFICATE DOWNLOAD (FR5 - Print certificate)
 router.get("/certificates/:referenceNo", authenticateToken, authorizeRoles(["staff", "superadmin"]), async (req, res, next) => {
  try {
    const rawRef = String(req.params.referenceNo || "").trim();

if (!/^[A-Za-z0-9-]+$/.test(rawRef)) {
  return res.status(400).json({ message: "Invalid reference number" });
}

const referenceNo = rawRef.toUpperCase();

  

const filePath = await getCertificateByReference(referenceNo);

if (!filePath) {
  return res.status(404).json({ message: "Certificate not found" });
}

// 🔐 OWNER CHECK 🔐 Security (FR6)  How to Test: Login as resident A Access cert of resident B → should be 403
/****NOTE: naka commet kasi Residents are not allowed to download certificates, Only staff/superadmin can access this route. Owner check not needed due to role restriction.
if ( 
  req.user.role === "resident" &&
  Number(req.user.id) !== Number(cert.ResidentID)
) {
  return res.status(403).json({ message: "Unauthorized access" });
} ***/

    if (filePath.includes("..")) {
  return res.status(400).json({ message: "Invalid file path" });
}

const baseDir = path.resolve(__dirname, "..");
const fullPath = path.resolve(baseDir, filePath);

if (!fullPath.startsWith(baseDir)) {
  return res.status(400).json({ message: "Invalid file path" });
}

    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ message: "File missing on server." });
    }

    return res.download(fullPath, `Certificate-${referenceNo}.pdf`);
   
  } catch (err) {
    next(err);
  }
});

// NEW ROUTE: REJECT REQUEST (FR3 - Reject + notify resident)
router.post("/requests/:id/reject", authenticateToken, authorizeRoles(["staff", "superadmin"]), async (req, res, next) => {
const conn = await db.getConnection();
if (!conn) {
  return res.status(500).json({ message: "Database connection failed" });
}
let transactionStarted = false;
let committed = false;

try {
  const requestId = Number(req.params.id);
 if (!req.user || !req.user.id) {
  return res.status(401).json({ message: "Unauthorized" });
}

const staffId = Number(req.user.id);

  if (!requestId || isNaN(requestId)) {
    return res.status(400).json({ message: "Invalid request ID" });
  }

  await conn.beginTransaction(); // ✅ ONLY ONCE
  transactionStarted = true;

    const [requestRows] = await conn.query(
      `SELECT r.*, res.Firstname, res.Email, r.ReferenceNo
       FROM requests r
       INNER JOIN residents res ON res.ResidentID = r.ResidentID
       WHERE r.RequestID = ? LIMIT 1`,
      [requestId]
    );

    const request = requestRows[0];
    if (!request) {
      await conn.rollback();
      return res.status(404).json({ message: "Request not found" });
    }

    if (request.Status !== "Pending") {
      await conn.rollback();
      return res.status(400).json({ message: "Only pending requests can be rejected" });
    }

    await conn.query(
      `UPDATE requests
       SET Status = 'Rejected', ProcessedBy = ?, DateProcessed = NOW()
       WHERE RequestID = ?`,
      [staffId, requestId]
    );

    await conn.query(
      `INSERT INTO request_logs (RequestID, StaffID, Status, ActionDate)
       VALUES (?, ?, 'Rejected', NOW())`,
      [requestId, staffId]
    );

    await conn.commit();
committed = true;

    setImmediate(() => {
  sendEmail({
    to: request.Email,
    subject: "Barangay E-Docs - Request Rejected",
    html: emailShell({
      title: "Request Rejected",
      content: `
        <p>Hello <strong>${escapeHtml(request.Firstname)}</strong>,</p>
        <p>Your request <strong>${escapeHtml(request.ReferenceNo)}</strong> has been rejected.</p>
        <p>Please contact the barangay office for details.</p>
      `
    }),
    text: `Hello ${request.Firstname}, your request ${request.ReferenceNo} has been rejected.`,
    requestId,
    referenceNo: request.ReferenceNo
  }).catch(err => console.warn("Rejection email failed:", err.message));
});

    return res.json({ message: "Request rejected" });
  
  } catch (error) {
    if (transactionStarted && !committed) {
  await conn.rollback();
}
    next(error);
  } finally {
    conn.release();
  }
});

// NEW ROUTE: GET PENDING RESIDENTS (FR1 - Account approval workflow)
router.get("/pending-residents", authenticateToken, authorizeRoles(["staff", "superadmin"]), async (req, res, next) => {
  try {
    const [rows] = await db.query(
  `SELECT ResidentID, Firstname, Middlename, Lastname, Address, DateRegistered, Email
   FROM residents
   WHERE AccountStatus = 'Pending'
   ORDER BY DateRegistered DESC
   LIMIT 50`
);

return res.json(rows);
  } catch (error) {
    next(error);
  }
});

// NEW ROUTE: APPROVE OR REJECT RESIDENT ACCOUNT (FR1 - Staff control)
router.put("/residents/:id/:action", authenticateToken, authorizeRoles(["staff", "superadmin"]), async (req, res, next) => {
  try {
   const residentId = Number(req.params.id);
if (!residentId || isNaN(residentId)) {
  return res.status(400).json({ message: "Invalid resident ID" });
}
    const action = String(req.params.action || "").toLowerCase();
    if (!["approve", "reject"].includes(action)) {
  return res.status(400).json({ message: "Invalid action" });
}
    const staffId = Number(req.user.id);


    const [rows] = await db.query(
      "SELECT ResidentID, Firstname, Email, AccountStatus FROM residents WHERE ResidentID = ? LIMIT 1",
      [residentId]
    );
    const resident = rows[0];


    if (!resident) {
      return res.status(404).json({ message: "Resident not found" });
    }


    if (resident.AccountStatus !== "Pending") {
      return res.status(400).json({ message: "Resident account is already processed" });
    }

    if (action === "approve") {
      await db.query(
        `UPDATE residents
         SET AccountStatus = 'Approved', ApprovedBy = ?, ApprovedAt = NOW()
         WHERE ResidentID = ?`,
        [staffId, residentId]
      );

      await sendEmail({
        to: resident.Email,
        subject: "Barangay E-Docs - Account Approved",
        html: emailShell({
          title: "Account Approved",
          content: `
            <p>Hello <strong>${escapeHtml(resident.Firstname)}</strong>,</p>
            <p>Your account has been approved. You can now log in to the portal.</p>
          `
        }),
        text: `Hello ${resident.Firstname}, your account has been approved.`,
        referenceNo: null
      }).catch((err) => console.warn("Resident approval email failed:", err.message));


      return res.json({ message: "Resident approved" });
    }

    if (action === "reject") {
      await db.query(
        `UPDATE residents
         SET AccountStatus = 'Rejected', ApprovedBy = ?, ApprovedAt = NOW()
         WHERE ResidentID = ?`,
        [staffId, residentId]
      );

      await sendEmail({
        to: resident.Email,
        subject: "Barangay E-Docs - Account Rejected",
        html: emailShell({
          title: "Account Rejected",
          content: `
           <p>Hello <strong>${escapeHtml(resident.Firstname)}</strong>,</p>
            <p>Your registration was not approved. Please contact the barangay office for assistance.</p>
          `
        }),
        text: `Hello ${resident.Firstname}, your account has been rejected.`,
        referenceNo: null
      }).catch((err) => console.warn("Resident rejection email failed:", err.message));


      return res.json({ message: "Resident rejected" });
    }

    return res.status(400).json({ message: "Invalid action" });
  } catch (error) {
    next(error);
  }
});


// NEW ROUTE: GET SINGLE REQUEST DETAILS (FR3 - View request details)
router.get(
  "/users",
  authenticateToken,
  authorizeRoles(["staff", "superadmin"]),
  async (req, res, next) => {
    try {

      const search = String(req.query.search || "").trim();

      const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
      const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
      const offset = (page - 1) * limit;

      const params = [];
      let where = "";

      if (search) {
        const like = `%${search}%`;

        where = `WHERE (
          Firstname LIKE ?
          OR Middlename LIKE ?
          OR Lastname LIKE ?
          OR Email LIKE ?
          OR Address LIKE ?
          OR ContactNo LIKE ?
        )`;

        params.push(like, like, like, like, like, like);
      }

      /* =========================
         TOTAL COUNT
      ========================= */
      const [countRows] = await db.query(
        `SELECT COUNT(*) AS total
         FROM residents
         ${where}`,
        params
      );

      const total = Number(countRows[0]?.total || 0);

      /* =========================
         PAGINATED DATA
      ========================= */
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
         ${where}
         ORDER BY DateRegistered DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );

      return res.json({
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        data: rows
      });

    } catch (error) {
      next(error);
    }
  }
);


// NEW ROUTE: CREATE STAFF ACCOUNT (Admin feature)
router.post("/create-staff", authenticateToken, authorizeRoles(["superadmin"]), async (req, res, next) => {
  try {
    //to avoid multiple spaces and ensure it's a string
    const fullname = String(req.body.fullname || "").trim().replace(/\s+/g, " ");
    // Basic sanitization for email and other fields
    const email = String(req.body.email || "").trim().toLowerCase();
    // Optional fields with basic sanitization
    const gender = String(req.body.gender || "").trim() || null;
    // Accept birthdate as string, but validate format (YYYY-MM-DD) and convert to Date object if valid
    const birthdate = req.body.birthdate || null;

    if (!fullname.trim() || !email) {
      return res.status(400).json({ message: "Full name and email are required" });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  return res.status(400).json({ message: "Invalid email format" });
}
// Check if email already exists (case-insensitive)
    const [existing] = await db.query(
      "SELECT StaffID FROM barangay_staff WHERE LOWER(Email) = ? LIMIT 1",
      [email]
    );
// We can also add a unique index on LOWER(Email) in the database for better performance and data integrity.
    if (existing.length > 0) {
      return res.status(409).json({ message: "Staff email already exists" });
    }

    const tempPassword = crypto.randomBytes(6).toString("base64url");
    const hashed = await bcrypt.hash(tempPassword, 10);

    const [roleRows] = await db.query(
      "SELECT RoleID FROM roles WHERE RoleName = 'staff' LIMIT 1"
    );
    const roleId = roleRows[0]?.RoleID || null;

    await db.query(
      `INSERT INTO barangay_staff
        (RoleID, FullName, Email, PasswordHash, MustChangePassword, DateOfBirth, Gender, RoleName)
       VALUES (?, ?, ?, ?, 1, ?, ?, 'staff')`,
      [roleId, fullname, email, hashed, birthdate, gender]
    );

   setImmediate(() => {
  sendEmail({
    to: email,
    subject: "Barangay E-Docs - Staff Account Created",
    html: emailShell({
      title: "Staff Account Created",
      content: `
        <p>Hello <strong>${escapeHtml(fullname)}</strong>,</p>
        <p>Your staff account has been created.</p>
        <p><strong>Temporary Password:</strong> ${escapeHtml(tempPassword)}</p>
        <p>Please change your password after first login.</p>
      `
    }),
    text: `Your temporary password is: ${tempPassword}`,
    referenceNo: null
  }).catch(err => console.warn("Staff email failed:", err.message));
});

    return res.status(201).json({
  message: "Staff account created successfully",
  tempPassword
});

  } catch (error) {
    next(error);
  }
});

function pathToRelative(filePath) {
  if (!filePath) return null;
  return filePath.replace(/\\/g, "/").replace(`${process.cwd().replace(/\\/g, "/")}/`, "");
}


// =========================================
// FINAL FIXED ROUTE (MERGED VERSION)
// =========================================
router.post("/requests", authenticateToken, authorizeRoles(["resident"]), async (req, res, next) => {
  try {
    const { documentType, purpose } = req.body;
    const residentId = req.user.id;

    if (!documentType || !purpose) {
      return res.status(400).json({ message: "All fields required" });
    }

    // ✅ Duplicate Request Protection
    const [existing] = await db.query(
      `SELECT RequestID FROM requests
       WHERE ResidentID = ? AND DocumentType = ? AND Purpose = ? AND Status = 'Pending'
       LIMIT 1`,
      [residentId, documentType, purpose]
    );

    if (existing.length > 0) {
      return res.status(409).json({ message: "Duplicate request exists" });
    }

    const referenceNo = `BRGY-${Date.now()}`;

    await db.query(
      `INSERT INTO requests (ResidentID, DocumentType, Purpose, Status, ReferenceNo, DateSubmitted)
       VALUES (?, ?, ?, 'Pending', ?, NOW())`,
      [residentId, documentType, purpose, referenceNo]
    );

    // ✅ Get email from DB
    const [rows] = await db.query(
      "SELECT Email FROM residents WHERE ResidentID = ?",
      [residentId]
    );

    const email = rows[0]?.Email;

    if (!email) {
      console.warn("No email found for resident:", residentId);
    }

    // ✅ Send email ONLY if meron
    if (email) {
      setImmediate(() => {
        sendEmail({
          to: email,
          subject: "Barangay E-Docs - Request Submitted",
          html: emailShell({
            title: "Request Submitted",
            content: `
              <p>Your request <strong>${referenceNo}</strong> has been received.</p>
            `
          }),
          text: `Your request ${referenceNo} has been submitted.`,
          referenceNo
        }).catch(err => console.warn("Submit email failed:", err.message));
      });
    }

    return res.status(201).json({ message: "Request submitted", referenceNo });

  } catch (err) {
    next(err);
  }
});

module.exports = router;
