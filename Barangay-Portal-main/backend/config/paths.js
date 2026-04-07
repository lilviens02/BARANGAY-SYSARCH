const path = require("path");

/* =========================
   ROOT DIRECTORY (backend)
========================= */
const ROOT_DIR = path.resolve(__dirname, "..");

/* =========================
   STORAGE DIRECTORIES
========================= */
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");
const CERTIFICATES_DIR = path.join(ROOT_DIR, "certificates");

module.exports = {
  ROOT_DIR,
  UPLOADS_DIR,
  CERTIFICATES_DIR
};