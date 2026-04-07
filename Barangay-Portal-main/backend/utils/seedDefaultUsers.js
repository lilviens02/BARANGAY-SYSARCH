const bcrypt = require("bcryptjs");
const db = require("../db");

const seedDefaultUsers = async () => {
  try {
    console.log("🌱 Seeding default users...");

    const [roles] = await db.query("SELECT RoleID, RoleName FROM roles");

    const roleMap = {};
    roles.forEach((r) => {
      if (r.RoleName) {
        roleMap[String(r.RoleName).toLowerCase()] = r.RoleID;
      }
    });

    const superadminRoleId = roleMap["superadmin"];
    const staffRoleId = roleMap["staff"];

    if (!superadminRoleId) {
      throw new Error("Role 'superadmin' not found in roles table");
    }

    if (!staffRoleId) {
      throw new Error("Role 'staff' not found in roles table");
    }

    const adminEmail = "admin@barangay.com";
    const [adminExists] = await db.query(
      "SELECT StaffID FROM barangay_staff WHERE LOWER(Email) = LOWER(?)",
      [adminEmail]
    );

    if (adminExists.length === 0) {
      const hashed = await bcrypt.hash("admin123", 10);

      await db.query(
        `INSERT INTO barangay_staff
         (RoleID, FullName, Email, PasswordHash, MustChangePassword, RoleName)
         VALUES (?, ?, ?, ?, 0, 'superadmin')`,
        [superadminRoleId, "System Administrator", adminEmail, hashed]
      );

      console.log("✅ Superadmin created");
      console.log("Email: admin@barangay.com");
      console.log("Password: admin123");
    } else {
      console.log("✅ Superadmin already exists");
    }

    const staffEmail = "staff@barangay.com";
    const [staffExists] = await db.query(
      "SELECT StaffID FROM barangay_staff WHERE LOWER(Email) = LOWER(?)",
      [staffEmail]
    );

    if (staffExists.length === 0) {
      const hashed = await bcrypt.hash("staff123", 10);

      await db.query(
        `INSERT INTO barangay_staff
         (RoleID, FullName, Email, PasswordHash, MustChangePassword, RoleName)
         VALUES (?, ?, ?, ?, 1, 'staff')`,
        [staffRoleId, "Default Staff", staffEmail, hashed]
      );

      console.log("✅ Staff created");
      console.log("Email: staff@barangay.com");
      console.log("Password: staff123");
    } else {
      console.log("✅ Staff already exists");
    }
  } catch (err) {
    console.error("❌ Seeding error:", err);
  }
};

module.exports = seedDefaultUsers;