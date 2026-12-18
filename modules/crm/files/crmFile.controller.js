// modules/crm/files/crmFile.controller.js

const { uploadCRMFile } = require("./crmFile.service");

exports.upload = async (req, res, next) => {
  try {
    const data = await uploadCRMFile(req.user, req.file);
    res.status(201).json({ success: true, message: "File uploaded", data });
  } catch (err) { next(err); }
};