const rateLimit = require("express-rate-limit");

/* =========================
   REUSABLE LIMITER FUNCTION
========================= */
const createLimiter = (windowMs, max, message) => {
  return rateLimit({
    windowMs,
    max,
    message: { message },
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        message
      });
    }
  });
};

/* =========================
   LOGIN LIMITER
========================= */
const loginLimiter = createLimiter(
  1 * 60 * 1000, // 1 minute muna
  50, //taas ko muna
  "Too many login attempts. Try again later."
);

/* =========================
   REGISTER LIMITER
========================= */
const registerLimiter = createLimiter(
  60 * 60 * 1000, // 1 hour
  10,
  "Too many registrations. Try again later."
);

/* =========================
   CHANGE PASSWORD LIMITER
========================= */
const changePasswordLimiter = createLimiter(
  15 * 60 * 1000, // 15 minutes
  5,
  "Too many password change attempts. Try again later."
);

/* =========================
   EXPORTS
========================= */
module.exports = {
  loginLimiter,
  registerLimiter,
  changePasswordLimiter
};