const fs = require("fs");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
require("dotenv").config();

const authRoutes = require("./routes/authRoutes");
const residentRoutes = require("./routes/residentRoutes");
const staffRoutes = require("./routes/staffRoutes");
// REMOVE THIS LINE const certificateRoutes = require("./routes/certificateRoutes");
const messageRoutes = require("./routes/messageRoutes");
const fileRoutes = require("./routes/fileRoutes");

const {
  loginLimiter,
  registerLimiter,
  changePasswordLimiter
} = require("./middleware/rateLimiter");

const { startEmailListener } = require("./services/emailListener");
const { UPLOADS_DIR, CERTIFICATES_DIR } = require("./config/paths");
const seedDefaultUsers = require("./utils/seedDefaultUsers");
const db = require("./db");

const app = express();
const PORT = Number(process.env.PORT) || 5000;

/* =========================
   ENSURE STORAGE DIRECTORIES
========================= */
for (const dir of [UPLOADS_DIR, CERTIFICATES_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/* =========================
   CORS CONFIG
========================= */
const corsOrigins = new Set(
  [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    process.env.FRONTEND_URL
  ].filter(Boolean)
);

const allowNoOrigin = process.env.ALLOW_NO_ORIGIN === "true";

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        if (allowNoOrigin) return callback(null, true);

        console.warn("Blocked request with no origin");
        return callback(new Error("Origin required"));
      }

      if (corsOrigins.has(origin)) return callback(null, true);

      console.warn("Blocked by CORS:", origin);
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true
  })
);

/* =========================
   SECURITY
========================= */
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
  })
);

app.use(morgan("dev"));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

/* =========================
   RATE LIMIT
========================= */
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 500,
    standardHeaders: true,
    legacyHeaders: false
  })
);

app.use("/api/login", loginLimiter);
app.use("/api/register", registerLimiter);
app.use("/api/change-password", changePasswordLimiter);

/* =========================
   HEALTH CHECK
========================= */
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "barangay-e-docs-api"
  });
});

/* =========================
   ROUTES
========================= */
app.use("/api", authRoutes);
app.use("/api", residentRoutes);
app.use("/api", staffRoutes);
//  REMOVE THIS LINE app.use("/api", certificateRoutes);
app.use("/api", messageRoutes);
app.use("/api", fileRoutes);

/* =========================
   404 HANDLER
========================= */
app.use((req, res) => {
  res.status(404).json({
    message: "Route not found"
  });
});

/* =========================
   ERROR HANDLER
========================= */
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);

  const status = err.statusCode || 500;

  res.status(status).json({
    message: err.expose ? err.message : "Internal server error"
  });
});

/* =========================
   START SERVER
========================= */
async function startServer() {
  try {
    const connection = await db.getConnection();
    console.log(" Connected to MySQL");
    connection.release();

    if (process.env.NODE_ENV !== "production") {
      await seedDefaultUsers();
    }

    try {
      await startEmailListener();
    } catch (err) {
      console.warn("Email listener did not start:", err.message);
    }

    app.listen(PORT, () => {
      console.log(`Barangay E-Docs API running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Database connection failed:", err);
    process.exit(1);
  }
}

startServer();