// modules/crm/records/records.controller.js
// Catalogue items, customers and contracts — one controller, kind from the route.

const service = require("./records.service");
const { handle } = require("../common/http");

const label = (kind) => service.KINDS[kind].label;

exports.list = (kind) => handle(async (req, res) => {
  res.json({ success: true, data: await service.list(req.user, kind, req.params.id, req.query) });
});

exports.create = (kind) => handle(async (req, res) => {
  const record = await service.create(req.user, kind, req.params.id, req.body);
  const code = record[service.KINDS[kind].codeField];
  res.status(201).json({ success: true, message: `${label(kind)} ${code} added`, data: record });
});

exports.get = (kind) => handle(async (req, res) => {
  res.json({ success: true, data: await service.getOne(req.user, kind, req.params.id) });
});

exports.update = (kind) => handle(async (req, res) => {
  const { record, changed } = await service.update(req.user, kind, req.params.id, req.body);
  res.json({ success: true, message: changed ? `${label(kind)} saved` : "Nothing changed", data: record });
});

exports.archive = (kind) => handle(async (req, res) => {
  const archived = req.body?.archived !== false;
  const record = await service.archive(req.user, kind, req.params.id, req.body || {});
  res.json({ success: true, message: `${label(kind)} ${archived ? "archived" : "restored"}`, data: record });
});

exports.history = (kind) => handle(async (req, res) => {
  res.json({ success: true, data: await service.history(req.user, kind, req.params.id, req.query.limit) });
});

exports.applyWorkOrder = handle(async (req, res) => {
  const data = await service.applyWorkOrder(req.user, req.params.id, req.body);
  const parts = [];
  if (data.customer.created) parts.push(`customer ${data.customer.customer_code} added`);
  parts.push(data.contract_created ? `contract ${data.contract.contract_code} added` : `contract ${data.contract.contract_code} ${data.contract_changed ? "updated" : "unchanged"}`);
  parts.push(`document ${data.document.doc_code} saved`);
  res.status(201).json({ success: true, message: parts.join(", ").replace(/^./, (c) => c.toUpperCase()), data });
});