// modules/aiSettings/aiSettings.routes.js
//
// Organisation AI settings — Org Admin only.
//   GET    /api/v1/ai-settings        current settings (key masked)
//   PUT    /api/v1/ai-settings        save provider / model / key / consent / on-off / limit
//   DELETE /api/v1/ai-settings/key    remove the key (turns AI off)
//   POST   /api/v1/ai-settings/test   test a new key or the saved one

const express = require("express");
const { authenticate } = require("../../middlewares/auth.middleware");
const { checkRole } = require("../../middlewares/checkRole.middleware");
const { aiLimiter } = require("./aiSettings.limiter");
const controller = require("./aiSettings.controller");

const router = express.Router();

router.use(authenticate, checkRole("org_admin"));

router.get("/", controller.get);
router.put("/", controller.save);
router.delete("/key", controller.removeKey);
router.post("/test", aiLimiter, controller.test);

module.exports = router;