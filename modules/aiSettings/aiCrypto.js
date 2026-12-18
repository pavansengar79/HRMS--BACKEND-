// modules/aiSettings/aiCrypto.js
//
// AES-256-GCM encryption for customer AI keys.
// Key: AI_KEY_ENCRYPTION_KEY (64 hex chars). Falls back to MFA_ENCRYPTION_KEY
// so no new secret is needed to start; set AI_KEY_ENCRYPTION_KEY to separate them.
// Generate: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

const crypto = require("crypto");
const AppError = require("../../utils/appError");

const getKey = () => {
  const hex = process.env.AI_KEY_ENCRYPTION_KEY || process.env.MFA_ENCRYPTION_KEY;
  if (!hex || hex.length !== 64) {
    throw new AppError("AI key storage is not configured on the server. Please contact support.", 503);
  }
  return Buffer.from(hex, "hex");
};

const encrypt = (text) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
};

const decrypt = (payload) => {
  const [iv, tag, enc] = String(payload || "").split(":");
  if (!iv || !tag || !enc) throw new AppError("Stored AI key is unreadable. Please enter it again.", 500);
  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(enc, "base64")), decipher.final()]).toString("utf8");
};

module.exports = { encrypt, decrypt };