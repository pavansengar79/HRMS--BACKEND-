// modules/crm/files/crmFile.service.js
//
// Uploads a CRM file buffer to Cloudinary under 1b/crm/<orgId>/.
// Images are stored as images; everything else (PDF, Word, Excel) as raw
// files so they download exactly as uploaded.

const cloudinary = require("cloudinary").v2;
const AppError = require("../../../utils/appError");

let configured = false;
const ensureConfig = () => {
  if (configured) return;
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new AppError("File storage is not configured. Please contact support.", 503);
  }
  cloudinary.config({
    cloud_name: CLOUDINARY_CLOUD_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
    secure: true,
  });
  configured = true;
};

const safeName = (name = "file") =>
  name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60) || "file";

// Replaceable in tests: storage.upload = async (buffer, options) => ({ secure_url, public_id, resource_type, bytes })
const storage = {
  upload: (buffer, options) =>
    new Promise((resolve, reject) => {
      ensureConfig();
      const stream = cloudinary.uploader.upload_stream(options, (err, result) => (err ? reject(err) : resolve(result)));
      stream.end(buffer);
    }),
};

const uploadCRMFile = async (user, file) => {
  const isImage = file.mimetype.startsWith("image/");
  const ext = (file.originalname.split(".").pop() || "").toLowerCase();
  const options = {
    folder: `1b/crm/${user.orgId}`,
    resource_type: isImage ? "image" : "raw",
    public_id: `${Date.now()}-${safeName(file.originalname)}${isImage ? "" : `.${ext}`}`,
    overwrite: false,
  };

  let result;
  try {
    result = await storage.upload(file.buffer, options);
  } catch (err) {
    if (err instanceof AppError) throw err;
    console.error("[crm] file upload failed:", err.message);
    throw new AppError("Could not upload the file. Please try again.", 502);
  }

  return {
    url: result.secure_url,
    public_id: result.public_id,
    resource_type: result.resource_type,
    original_name: file.originalname,
    mime_type: file.mimetype,
    size: file.size,
  };
};

module.exports = { uploadCRMFile, storage };