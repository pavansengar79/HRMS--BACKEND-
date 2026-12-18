// modules/aiSettings/aiSettings.service.js
//
// Organisation AI settings ("bring your own key").
//   - The key is encrypted before saving and never returned (only last 4 chars).
//   - AI is used only when the Org Admin has switched it on, saved a key and
//     accepted that documents are sent to the AI provider.
//   - Optional platform key (1B pays): CRM_AI_PLATFORM_ENABLED=true and
//     GOOGLE_GENERATIVE_AI_API_KEY set on the server. Off by default.

const AppError = require("../../utils/appError");
const OrgAiSetting = require("./aiSettings.model");
const { encrypt, decrypt } = require("./aiCrypto");
const providers = require("./aiProviders");
const { toObjectId } = require("../crm/common/access");

const PROVIDERS = ["gemini", "openai"];
const currentMonth = () => new Date().toISOString().slice(0, 7);

const platformAvailable = () =>
  process.env.CRM_AI_PLATFORM_ENABLED === "true" && Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY);
const platformLimit = () => Number(process.env.CRM_AI_PLATFORM_MONTHLY_LIMIT || 100);

const requireOrg = (user) => {
  if (!user?.orgId) throw new AppError("AI settings belong to an organisation", 403);
  return toObjectId(user.orgId);
};

const view = (doc) => {
  const month = currentMonth();
  return {
    enabled: Boolean(doc?.enabled),
    provider: doc?.provider || "gemini",
    model: doc?.model || "",
    default_models: providers.DEFAULT_MODELS,
    has_key: Boolean(doc?.key_last4),
    key_last4: doc?.key_last4 || null,
    key_updated_at: doc?.key_updated_at || null,
    consent_accepted: Boolean(doc?.consent_accepted),
    monthly_limit: doc?.monthly_limit ?? 500,
    usage: { month, count: doc?.usage_month === month ? doc.usage_count : 0 },
    last_test_ok: doc?.last_test_ok ?? null,
    last_test_at: doc?.last_test_at || null,
    platform_ai_available: platformAvailable(),
  };
};

const cleanKey = (key) => {
  const k = String(key || "").trim();
  if (k.length < 20 || k.length > 300 || /\s/.test(k)) {
    throw new AppError("This does not look like a valid API key", 400);
  }
  return k;
};

const getSettings = async (user) => {
  const doc = await OrgAiSetting.findOne({ org_id: requireOrg(user) }).lean();
  return view(doc);
};

const saveSettings = async (user, body = {}) => {
  const orgId = requireOrg(user);
  const doc = (await OrgAiSetting.findOne({ org_id: orgId }).select("+api_key_enc")) || new OrgAiSetting({ org_id: orgId });

  if ("provider" in body) {
    if (!PROVIDERS.includes(body.provider)) throw new AppError(`Provider must be one of: ${PROVIDERS.join(", ")}`, 400);
    if (doc.provider !== body.provider && !body.api_key) {
      // A key belongs to one provider; switching providers needs a new key.
      doc.api_key_enc = null;
      doc.key_last4 = null;
    }
    doc.provider = body.provider;
  }
  if ("model" in body) doc.model = String(body.model || "").trim().slice(0, 80);
  if ("monthly_limit" in body) {
    const n = Number(body.monthly_limit);
    if (!Number.isInteger(n) || n < 0 || n > 10000) throw new AppError("Monthly limit must be a whole number between 0 and 10000", 400);
    doc.monthly_limit = n;
  }
  if (body.api_key) {
    const key = cleanKey(body.api_key);
    doc.api_key_enc = encrypt(key);
    doc.key_last4 = key.slice(-4);
    doc.key_updated_at = new Date();
    doc.key_updated_by = toObjectId(user.userId);
    doc.last_test_ok = null;
  }
  if ("consent_accepted" in body) {
    doc.consent_accepted = Boolean(body.consent_accepted);
    doc.consent_by = doc.consent_accepted ? toObjectId(user.userId) : null;
    doc.consent_at = doc.consent_accepted ? new Date() : null;
  }
  if ("enabled" in body) {
    const turnOn = Boolean(body.enabled);
    if (turnOn && !doc.key_last4 && !platformAvailable()) throw new AppError("Add an API key before turning AI on", 400);
    if (turnOn && !doc.consent_accepted) throw new AppError("Please accept that documents are sent to the AI provider", 400);
    doc.enabled = turnOn;
  }
  doc.updated_by = toObjectId(user.userId);
  await doc.save();
  return view(doc);
};

const removeKey = async (user) => {
  const doc = await OrgAiSetting.findOne({ org_id: requireOrg(user) }).select("+api_key_enc");
  if (!doc) return view(null);
  doc.api_key_enc = null;
  doc.key_last4 = null;
  doc.enabled = false;
  doc.last_test_ok = null;
  doc.key_updated_at = new Date();
  doc.key_updated_by = toObjectId(user.userId);
  doc.updated_by = toObjectId(user.userId);
  await doc.save();
  return view(doc);
};

// Test a new key (body.api_key) or the saved one.
const testKey = async (user, body = {}) => {
  const orgId = requireOrg(user);
  const doc = await OrgAiSetting.findOne({ org_id: orgId }).select("+api_key_enc");
  const provider = body.provider || doc?.provider || "gemini";
  if (!PROVIDERS.includes(provider)) throw new AppError(`Provider must be one of: ${PROVIDERS.join(", ")}`, 400);

  let apiKey;
  if (body.api_key) apiKey = cleanKey(body.api_key);
  else if (doc?.api_key_enc) apiKey = decrypt(doc.api_key_enc);
  else throw new AppError("Enter an API key to test", 400);

  let ok = false;
  let message;
  try {
    ok = await providers.testConnection({ provider, apiKey, model: body.model ?? doc?.model });
    message = ok ? "Connected" : "The AI answered, but not as expected. Check the model name.";
  } catch (err) {
    message = err.kind === "auth" ? "The API key was rejected by the provider"
      : err.kind === "quota" ? "The key works, but its quota or rate limit is used up"
      : err.kind === "timeout" ? "The AI provider did not answer in time"
      : "Could not connect to the AI provider";
  }

  if (doc && !body.api_key) {
    doc.last_test_ok = ok;
    doc.last_test_at = new Date();
    await doc.save();
  }
  return { ok, message };
};

// Which AI (if any) to use for this organisation right now.
const resolveConfig = async (orgId) => {
  const doc = await OrgAiSetting.findOne({ org_id: toObjectId(orgId) }).select("+api_key_enc");
  if (doc?.enabled && doc.api_key_enc && doc.consent_accepted) {
    return {
      available: true, source: "org", provider: doc.provider, model: doc.model,
      apiKey: decrypt(doc.api_key_enc), limit: doc.monthly_limit, doc,
    };
  }
  if (doc?.enabled && doc.consent_accepted && platformAvailable()) {
    return {
      available: true, source: "platform", provider: "gemini", model: "",
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY, limit: platformLimit(), doc,
    };
  }
  const reason = !doc?.enabled ? "AI auto-fill is turned off. An Org Admin can switch it on in Settings → AI Integration."
    : !doc.consent_accepted ? "AI auto-fill needs consent in Settings → AI Integration."
    : "No AI key is saved. An Org Admin can add one in Settings → AI Integration.";
  return { available: false, reason };
};

// Monthly document limit — checked before calling the AI.
const checkLimit = (config) => {
  const month = currentMonth();
  const used = config.doc.usage_month === month ? config.doc.usage_count : 0;
  if (config.limit !== undefined && used >= config.limit) {
    throw new AppError(`Monthly AI limit reached (${config.limit} documents). Fill the fields manually or raise the limit in Settings → AI Integration.`, 429);
  }
  return used;
};

// Count one successful AI document read.
const recordUsage = async (config) => {
  const month = currentMonth();
  await OrgAiSetting.updateOne(
    { _id: config.doc._id },
    config.doc.usage_month === month ? { $inc: { usage_count: 1 } } : { $set: { usage_month: month, usage_count: 1 } }
  );
};

module.exports = { getSettings, saveSettings, removeKey, testKey, resolveConfig, checkLimit, recordUsage, PROVIDERS };