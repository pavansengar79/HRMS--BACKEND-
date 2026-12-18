// modules/crm/files/crmUpload.middleware.js
//
// Keeps the uploaded file in memory (needed for AI reading) instead of the
// shared HRMS Cloudinary storage, so config/cloudinary.js stays untouched.

const multer = require("multer");
const { MAX_UPLOAD_BYTES } = require("../common/crmConstants");

const ALLOWED_TYPES = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_TYPES[file.mimetype]) return cb(null, true);
    const err = new Error("Only PDF, JPG, PNG, WEBP, Word and Excel files are allowed");
    err.statusCode = 400;
    return cb(err);
  },
});

// Single file in field "file", with friendly errors.
const singleFile = (req, res, next) =>
  upload.single("file")(req, res, (err) => {
    if (!err) {
      if (!req.file) return res.status(400).json({ success: false, message: "Please attach a file (field name: file)" });
      return next();
    }
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ success: false, message: `File is too large. Maximum size is ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB` });
    }
    return res.status(err.statusCode || 400).json({ success: false, message: err.message || "Upload failed" });
  });

module.exports = { singleFile, ALLOWED_TYPES };