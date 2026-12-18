// modules/crm/documents/document.controller.js

const service = require("./document.service");
const { handle } = require("../common/http");

exports.listForProfile = handle(async (req, res) => {
  res.json({ success: true, data: await service.listForProfile(req.user, req.params.id, req.query) });
});

exports.create = handle(async (req, res) => {
  const doc = await service.createDocument(req.user, req.params.id, req.body);
  res.status(201).json({ success: true, message: `${doc.document} added (${doc.doc_code})`, data: doc });
});

exports.apply = handle(async (req, res) => {
  const data = await service.applyDocument(req.user, req.params.id, req.body);
  const n = data.fields_applied.length + data.turnover_years_applied.length;
  res.status(201).json({
    success: true,
    message: `${data.document.doc_code} saved${n ? ` and ${n} value(s) put into the profile` : ""}`,
    data,
  });
});

exports.update = handle(async (req, res) => {
  const { document, changed } = await service.updateDocument(req.user, req.params.id, req.body);
  res.json({ success: true, message: changed ? "Document saved" : "Nothing changed", data: document });
});

exports.archive = handle(async (req, res) => {
  const archived = req.body?.archived !== false;
  const doc = await service.archiveDocument(req.user, req.params.id, req.body || {});
  res.json({ success: true, message: archived ? "Document archived" : "Document restored", data: doc });
});

exports.history = handle(async (req, res) => {
  res.json({ success: true, data: await service.documentHistory(req.user, req.params.id, req.query.limit) });
});

exports.expiring = handle(async (req, res) => {
  res.json({ success: true, data: await service.expiring(req.user, req.query) });
});

exports.getChecklist = handle(async (req, res) => {
  res.json({ success: true, data: await service.getChecklist(req.user) });
});

exports.setChecklist = handle(async (req, res) => {
  res.json({ success: true, message: "Checklist saved", data: await service.setChecklist(req.user, req.body) });
});