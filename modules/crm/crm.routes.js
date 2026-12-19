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
//
// Phase 1 — Seller profile + Doc Library
//   GET    /companies                   companies + their profile (crm.profile.read)
//   GET    /users                       people of the organisation, for owner pickers (crm.profile.read)
//   GET    /profiles                    profiles the user can see              (crm.profile.read)
//   POST   /profiles                    create for a company { company_id }    (crm.profile.create)
//   GET    /profiles/:id                one profile + summary + readiness       (crm.profile.read)
//   PUT    /profiles/:id                change fields / access                  (crm.profile.update)
//   PUT    /profiles/:id/turnover       replace turnover list                   (crm.profile.update)
//   PUT    /profiles/:id/contacts       replace contacts list                   (crm.profile.update)
//   PATCH  /profiles/:id/archive        { archived: true|false }                (crm.profile.update)
//   GET    /profiles/:id/history        audit log                               (crm.profile.read)
//   GET    /profiles/:id/documents      Doc Library + checklist                 (crm.documents.read)
//   POST   /profiles/:id/documents      add a document                          (crm.documents.create)
//   POST   /profiles/:id/apply-document save AI-read document + fill profile    (crm.documents.create + crm.profile.update)
//   PUT    /documents/:id               change a document                       (crm.documents.update)
//   PATCH  /documents/:id/archive       { archived: true|false }                (crm.documents.update)
//   GET    /documents/:id/history       audit log                               (crm.documents.read)
//   GET    /documents/expiring?days=30  expiring / expired documents            (crm.documents.read)
//   GET    /doc-checklist               standard document checklist             (crm.documents.read)
//   PUT    /doc-checklist               replace it { items } or { reset: true } (crm.reflist.update)
//
// Phase 2 — Catalogue, Customers, Contracts (crm.<kind>.read / create / update)
//   GET    /profiles/:id/{catalogue|customers|contracts}   list (filters: q, status, category, customer_id, year)
//   POST   /profiles/:id/{catalogue|customers|contracts}   add
//   GET    /{catalogue|customers|contracts}/:id            one record (+ contracts / documents)
//   PUT    /{catalogue|customers|contracts}/:id            change
//   PATCH  /{catalogue|customers|contracts}/:id/archive    { archived: true|false }
//   GET    /{catalogue|customers|contracts}/:id/history    audit log
//   GET    /profiles/:id/experience                         experience snapshot     (crm.contracts.read)
//   POST   /profiles/:id/apply-work-order                   AI work order → customer + contract + document
//                                                           (crm.contracts.create + crm.documents.create)

const express = require("express");
const { authenticate } = require("../../middlewares/auth.middleware");
const { requireModule } = require("../../middlewares/requireModule.middleware");
const checkPermission = require("../../middlewares/permission.middleware");
const { singleFile } = require("./files/crmUpload.middleware");
const { aiLimiter } = require("../aiSettings/aiSettings.limiter");

const refList = require("./refList/refList.controller");
const files   = require("./files/crmFile.controller");
const ai      = require("./ai/ai.controller");
const profile = require("./profile/profile.controller");
const docs    = require("./documents/document.controller");
const records = require("./records/records.controller");

const router = express.Router();

router.use(authenticate, requireModule("crm"));

router.get("/ref-lists", refList.getLists);
router.post("/ref-lists", checkPermission("crm.reflist.update"), refList.addValue);
router.delete("/ref-lists/:id", checkPermission("crm.reflist.update"), refList.removeValue);

router.post("/files", checkPermission("crm.files.create"), singleFile, files.upload);

router.get("/ai/status", ai.status);
router.get("/ai/doc-types", ai.docTypes);
router.post("/ai/extract", checkPermission("crm.ai.use"), aiLimiter, singleFile, ai.extract);

// ── Phase 1: seller profile ──────────────────────────────────
const can = (slug) => checkPermission(slug);
router.get("/companies", can("crm.profile.read"), profile.companies);
router.get("/users", can("crm.profile.read"), profile.users);
router.get("/profiles", can("crm.profile.read"), profile.list);
router.post("/profiles", can("crm.profile.create"), profile.create);
router.get("/profiles/:id", can("crm.profile.read"), profile.get);
router.put("/profiles/:id", can("crm.profile.update"), profile.update);
router.put("/profiles/:id/turnover", can("crm.profile.update"), profile.turnover);
router.put("/profiles/:id/contacts", can("crm.profile.update"), profile.contacts);
router.patch("/profiles/:id/archive", can("crm.profile.update"), profile.archive);
router.get("/profiles/:id/history", can("crm.profile.read"), profile.history);

// ── Phase 1: Doc Library ────────────────────────────────────
router.get("/profiles/:id/documents", can("crm.documents.read"), docs.listForProfile);
router.post("/profiles/:id/documents", can("crm.documents.create"), docs.create);
router.post("/profiles/:id/apply-document", can("crm.documents.create"), can("crm.profile.update"), docs.apply);
router.get("/documents/expiring", can("crm.documents.read"), docs.expiring);
router.put("/documents/:id", can("crm.documents.update"), docs.update);
router.patch("/documents/:id/archive", can("crm.documents.update"), docs.archive);
router.get("/documents/:id/history", can("crm.documents.read"), docs.history);
router.get("/doc-checklist", can("crm.documents.read"), docs.getChecklist);
router.put("/doc-checklist", can("crm.reflist.update"), docs.setChecklist);

// ── Phase 2: catalogue, customers, contracts ────────────────
for (const kind of ["catalogue", "customers", "contracts"]) {
  router.get(`/profiles/:id/${kind}`, can(`crm.${kind}.read`), records.list(kind));
  router.post(`/profiles/:id/${kind}`, can(`crm.${kind}.create`), records.create(kind));
  router.get(`/${kind}/:id`, can(`crm.${kind}.read`), records.get(kind));
  router.put(`/${kind}/:id`, can(`crm.${kind}.update`), records.update(kind));
  router.patch(`/${kind}/:id/archive`, can(`crm.${kind}.update`), records.archive(kind));
  router.get(`/${kind}/:id/history`, can(`crm.${kind}.read`), records.history(kind));
}
router.get("/profiles/:id/experience", can("crm.contracts.read"), profile.experience);
router.post("/profiles/:id/apply-work-order", can("crm.contracts.create"), can("crm.documents.create"), records.applyWorkOrder);

module.exports = router;