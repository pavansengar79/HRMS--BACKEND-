// modules/crm/ai/ai.controller.js

const service = require("./extract.service");
const docTypes = require("./docTypes");

exports.status = async (req, res, next) => {
  try {
    res.json({ success: true, data: await service.status(req.user) });
  } catch (err) { next(err); }
};

exports.docTypes = (req, res) => {
  res.json({ success: true, data: docTypes.list() });
};

exports.extract = async (req, res, next) => {
  try {
    const data = await service.extractFromFile(req.user, req.file, req.body?.doc_type || null);
    const message = data.ok ? `Read ${data.filled_count} field(s) from the document — please review` : data.message;
    res.json({ success: true, message, data });
  } catch (err) { next(err); }
};