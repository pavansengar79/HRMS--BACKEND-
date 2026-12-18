// modules/crm/crm.routes.js
//
// CRM module — mounted at /api/v1/crm. Every route needs a logged-in
// user whose organisation has the "crm" module in its plan.
//
//   GET    /ref-lists            dropdown values (defaults + organisation's own)
//   POST   /ref-lists            add an organisation value      (crm.reflist.update)
//   DELETE /ref-lists/:id        remove an organisation value   (crm.reflist.update)
//   POST   /files                upload a file (field "file")   (crm.files.create)
//   GET    /ai/status            is AI auto-fill available?
//   GET    /ai/doc-types         documents the AI can read
//   POST   /ai/extract           read a file with AI → values to review (crm.ai.use)

const express = require("express");
const { authenticate } = require("../../middlewares/auth.middleware");
const { requireModule } = require("../../middlewares/requireModule.middleware");
const checkPermission = require("../../middlewares/permission.middleware");
const { singleFile } = require("./files/crmUpload.middleware");
const { aiLimiter } = require("../aiSettings/aiSettings.limiter");

const refList = require("./refList/refList.controller");
const files   = require("./files/crmFile.controller");
const ai      = require("./ai/ai.controller");

const router = express.Router();

router.use(authenticate, requireModule("crm"));

router.get("/ref-lists", refList.getLists);
router.post("/ref-lists", checkPermission("crm.reflist.update"), refList.addValue);
router.delete("/ref-lists/:id", checkPermission("crm.reflist.update"), refList.removeValue);

router.post("/files", checkPermission("crm.files.create"), singleFile, files.upload);

router.get("/ai/status", ai.status);
router.get("/ai/doc-types", ai.docTypes);
router.post("/ai/extract", checkPermission("crm.ai.use"), aiLimiter, singleFile, ai.extract);

module.exports = router;