// modules/aiSettings/aiSettings.limiter.js
//
// Per-organisation limit on AI calls (key tests and document reads):
// 30 per 10 minutes, so a stuck screen or a script cannot run up the
// customer's AI bill. The monthly document limit is checked separately.

const { rateLimit } = require("express-rate-limit");

const isDisabled = process.env.RATE_LIMIT_DISABLED === "true";

const aiLimiter = isDisabled
  ? (req, res, next) => next()
  : rateLimit({
      windowMs: 10 * 60 * 1000,
      limit: 30,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => `ai:${req.user?.orgId || "none"}`,
      handler: (req, res) =>
        res.status(429).json({ success: false, message: "Too many AI requests. Please wait a few minutes and try again." }),
    });

module.exports = { aiLimiter };