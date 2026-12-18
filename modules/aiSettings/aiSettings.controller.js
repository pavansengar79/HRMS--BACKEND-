// modules/aiSettings/aiSettings.controller.js

const service = require("./aiSettings.service");

exports.get = async (req, res, next) => {
  try {
    res.json({ success: true, data: await service.getSettings(req.user) });
  } catch (err) { next(err); }
};

exports.save = async (req, res, next) => {
  try {
    const data = await service.saveSettings(req.user, req.body || {});
    res.json({ success: true, message: "AI settings saved", data });
  } catch (err) { next(err); }
};

exports.removeKey = async (req, res, next) => {
  try {
    const data = await service.removeKey(req.user);
    res.json({ success: true, message: "API key removed and AI turned off", data });
  } catch (err) { next(err); }
};

exports.test = async (req, res, next) => {
  try {
    const result = await service.testKey(req.user, req.body || {});
    res.json({ success: true, message: result.message, data: result });
  } catch (err) { next(err); }
};