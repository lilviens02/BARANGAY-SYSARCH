const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { authenticateToken } = require("../middleware/auth");
const { sendEmail, emailShell } = require("../services/emailListener");
const { loginLimiter, registerLimiter } = require("../middleware/rateLimiter");

const router = express.Router();

// Prevents accidental leak 
function signUser({ id, role, mustChangePassword = false }) {
  return jwt.sign(
    { id, role, mustChangePassword },
    process.env.JWT_SECRET,
    { expiresIn: "1d" }
  );
}


function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeRoleInput(role) {
  const value = String(role || "resident").toLowerCase();
  if (["staff", "superadmin"].includes(value)) return value;
  return "resident";
}

/* =========================
   REGISTER 
========================= */
router.post("/register", registerLimiter, async (req, res, next) => {
  try {
    const {
      firstname,
      middlename,
      lastname,
      gender,
      birthdate,
      contact,
      address,
      email,
      password
    } = req.body;

    // CLEAN VALUES
    const cleanFirstName = firstname?.trim();
    const cleanLastName = lastname?.trim();
    const cleanEmail = email?.trim().toLowerCase();
    const cleanAddress = address?.trim();
    const cleanContact = contact?.trim();

    // REQUIRED FIELDS
    if (
      !cleanFirstName ||
      !cleanLastName ||
      !gender ||
      !birthdate ||
      !cleanContact ||
      !cleanAddress ||
      !cleanEmail ||
      !password
    ) {
      return res.status(400).json({ message: "All fields are required" });
    }

    // EMAIL VALIDATION
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ message: "Invalid email format" });
    }

    // PASSWORD VALIDATION
    if (password.length < 8 || !/\d/.test(password)) {
      return res.status(400).json({
        message: "Password must be at least 8 characters and contain a number"
      });
    }

    // CONTACT VALIDATION
    const contactRegex = /^[0-9]{10,15}$/;
    if (!contactRegex.test(cleanContact)) {
      return res.status(400).json({
        message: "Invalid contact number"
      });
    }

    // GENDER VALIDATION
const allowedGenders = ["Male", "Female", "Other"];

// 1. Normalize the   gender input to ensure consistent formatting
const cleanGender = String(gender || "").trim();
const normalizedGender =
  cleanGender.charAt(0).toUpperCase() + cleanGender.slice(1).toLowerCase();

// 2. Check if the normalized gender is in the list of allowed values
if (!allowedGenders.includes(normalizedGender)) {
  return res.status(400).json({
    message: "Invalid gender value"
  });
}


    // CHECK EXISTING EMAIL 
    const [existing] = await db.query(
      "SELECT ResidentID FROM residents WHERE LOWER(Email) = ? LIMIT 1",
      [cleanEmail]
    );

    if (existing.length > 0) {
      return res.status(409).json({ message: "Email is already registered" });
    }

    // HASH PASSWORD
    const hashedPassword = await bcrypt.hash(password, 10);

    // INSERT CLEAN DATA
  const [result] = await db.query(
  `INSERT INTO residents
   (Firstname, Middlename, Lastname, Address, DateOfBirth, Gender, ContactNo, Email, PasswordHash, AccountStatus)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
  [
    cleanFirstName,
    middlename ? middlename.trim() : null,
    cleanLastName,
    cleanAddress,
    birthdate,
    normalizedGender,
    cleanContact,
    cleanEmail,
    hashedPassword
  ]
);



    const content = `
      <p>Hello <strong>${escapeHtml(cleanFirstName)}</strong>,</p>
      <p>Your Barangay E-Docs registration has been received and is waiting for approval.</p>
      <p>Once approved, you can log in using your email address.</p>
      <p style="margin-top:20px;">Thank you.</p>
    `;

    await sendEmail({
      to: cleanEmail,
      subject: "Barangay E-Docs - Registration Received",
      html: emailShell({
        title: "Registration Received",
        content
      }),
      text: `Hello ${cleanFirstName}, your registration has been received and is pending approval.`,
      referenceNo: null
    }).catch(err => {
      console.warn("Registration email failed:", err.message);
    });

    return res.status(201).json({
      message: "Registration successful. Wait for account approval.",
      residentId: result.insertId
    });

  } catch (error) {
    next(error);
  }
});

/* =========================
   LOGIN
========================= */
router.post("/login", loginLimiter, async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
   
   // Just verify role AFTER fetching user
    const roleHint = normalizeRoleInput(req.body.role);

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    // RESIDENT LOGIN
    if (roleHint === "resident") {

      const [rows] = await db.query(
        "SELECT * FROM residents WHERE LOWER(Email) = ? LIMIT 1",
        [email]
      );

      const resident = rows[0];

      if (!resident) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      if (resident.AccountStatus !== "Approved") {
        return res.status(403).json({ message: "Account is not approved yet" });
      }

      const ok = await bcrypt.compare(password, resident.PasswordHash);

      if (!ok) {
        return res.status(401).json({ message: "Invalid credentials" });
      }

      const user = {
        id: resident.ResidentID,
        role: "resident",
        
        
      };

      const profile = {
        id: resident.ResidentID,
        firstname: resident.Firstname,
        middlename: resident.Middlename,
        lastname: resident.Lastname,
        email: resident.Email,
       role: "resident", 
        mustChangePassword: false,
        accountStatus: resident.AccountStatus
      };

      const token = signUser(user);

      return res.json({ token, user: profile });
    }

    // STAFF LOGIN
    const [rows] = await db.query(
      `SELECT s.*, r.RoleName AS RoleLabel
       FROM barangay_staff s
       LEFT JOIN roles r ON r.RoleID = s.RoleID
       WHERE LOWER(s.Email) = ? LIMIT 1`,
      [email]
    );

    const staff = rows[0];

    if (!staff) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const actualRole = String(staff.RoleName || staff.RoleLabel || "staff").toLowerCase();

    if (actualRole !== roleHint) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(password, staff.PasswordHash);

    if (!ok) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const user = {
      id: staff.StaffID,
      role: actualRole,
      mustChangePassword: Boolean(staff.MustChangePassword)
    };

    const profile = {
      id: staff.StaffID,
      fullname: staff.FullName,
      email: staff.Email,
      role: actualRole, 
      accountStatus: "active",
      mustChangePassword: Boolean(staff.MustChangePassword)
    };

    const token = signUser(user);

    return res.json({ token, user: profile });

  } catch (error) {
    next(error);
  }
});

/* =========================
   CHANGE PASSWORD (FIX 5 APPLIED)
========================= */
router.put("/change-password", authenticateToken, async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;
  const userId = req.user.id;
  const role = req.user.role;

  try {
    let table = "";
    let idField = "";
    let passwordField = "";

    if (role === "resident") {
      table = "residents";
      idField = "ResidentID";
      passwordField = "PasswordHash";
    } else {
      table = "barangay_staff";
      idField = "StaffID";
      passwordField = "PasswordHash";
    }

    const [rows] = await db.query(
      `SELECT ${passwordField}, MustChangePassword 
       FROM ${table} 
       WHERE ${idField} = ?`,
      [userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    const user = rows[0];

    // NEW PASSWORD VALIDATION
    if (!newPassword || newPassword.length < 8 || !/\d/.test(newPassword)) {
      return res.status(400).json({
        message: "Password must be at least 8 characters and contain a number"
      });
    }

    // REQUIRE CURRENT PASSWORD IF NOT FORCED
    if (!user.MustChangePassword) {
      if (!currentPassword) {
        return res.status(400).json({
          message: "Current password is required"
        });
      }

      const isMatch = await bcrypt.compare(
        currentPassword,
        user[passwordField]
      );

      if (!isMatch) {
        return res.status(401).json({
          message: "Current password is incorrect"
        });
      }
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await db.query(
      `UPDATE ${table}
       SET ${passwordField} = ?, MustChangePassword = 0
       WHERE ${idField} = ?`,
      [hashedPassword, userId]
    );

    const newToken = signUser({
  id: userId,
  role,
  mustChangePassword: false
});

const userProfile =
  role === "resident"
    ? { id: userId, role, mustChangePassword: false }
    : { id: userId, role, mustChangePassword: false };

return res.json({
  message: "Password updated successfully",
  token: newToken,
  user: userProfile
});

  } catch (err) {
    next(err);
  }
});

module.exports = router;