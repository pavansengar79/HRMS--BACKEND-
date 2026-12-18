// modules/crm/refList/refList.controller.js

const service = require("./refList.service");

exports.getLists = async (req, res, next) => {
  try {
    const names = String(req.query.names || "").split(",").map((s) => s.trim()).filter(Boolean);
    const data = await service.getLists(req.user, names);
    res.json({ success: true, data });
  } catch (err) { next(err); }
};

exports.addValue = async (req, res, next) => {
  try {
    const data = await service.addValue(req.user, req.body || {});
    res.status(201).json({ success: true, message: "Value added", data });
  } catch (err) { next(err); }
};

exports.removeValue = async (req, res, next) => {
  try {
    await service.removeValue(req.user, req.params.id);
    res.json({ success: true, message: "Value removed" });
  } catch (err) { next(err); }
};