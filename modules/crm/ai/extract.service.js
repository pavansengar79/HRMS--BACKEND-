// modules/crm/ai/extract.service.js
//
// Reads an uploaded document with the organisation's AI and returns
// suggested values for the user to review. Nothing is saved here.
//
// Flow: resolve AI config (org key / platform / none) → check monthly limit
//       → ask AI for { doc_type, fields } → clean + validate every field
//       → cross-checks (PAN inside GSTIN, expiry) → response for the review screen.

const AppError = require("../../../utils/appError");
const aiSettings = require("../../aiSettings/aiSettings.service");
const providers = require("../../aiSettings/aiProviders");
const REF_DEFAULTS = require("../refList/refList.defaults");
const { DOC_TYPES, COMMON_FIELDS } = require("./docTypes");
const { checks, toIsoDate, toAmount, toInt } = require("./validators");

const AI_READABLE = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const LOW_CONFIDENCE = 0.6;

const buildPrompt = (hintType) => {
  const catalogue = Object.entries(DOC_TYPES)
    .map(([key, t]) => {
      const fields = [...t.fields, ...COMMON_FIELDS].map((f) => `${f.key} (${f.type})`).join(", ");
      return `- ${key}: ${t.label} — ${t.hint}. Fields: ${fields}`;
    })
    .join("\n");

  const hint = hintType && DOC_TYPES[hintType]
    ? `\nThe user says this is a "${DOC_TYPES[hintType].label}". Check that this is true; if not, use the correct type.`
    : "";

  return `You read Indian business documents for a company that bids on government tenders.
Identify the document type from this list and read its fields:
${catalogue}
${hint}
Rules:
- Return ONLY JSON in this shape:
  {"doc_type": "<key from the list>", "confidence": <0..1>,
   "fields": {"<field key>": {"value": <value or null>, "confidence": <0..1>}}}
- Copy values exactly as printed. If a field is not on the document, use null. Never guess.
- Dates as YYYY-MM-DD. Amounts as plain numbers in rupees (convert lakh/crore).
- turnover_list: a list like [{"financial_year": "2023-24", "turnover_inr": 12500000}].
- enum fields: use the wording printed on the document.`;
};

const matchEnum = (listName, raw) => {
  const options = REF_DEFAULTS[listName] || [];
  const v = String(raw).trim().toLowerCase();
  const exact = options.find((o) => o.toLowerCase() === v);
  if (exact) return exact;
  const loose = options.find((o) => v.includes(o.toLowerCase()) || o.toLowerCase().includes(v));
  if (loose) return loose;
  if (listName === "Constitution" && /proprietor/.test(v)) return "Proprietorship";
  if (listName === "Constitution" && /limited liability/.test(v)) return "LLP";
  return null;
};

const normaliseFY = (v) => {
  const m = String(v || "").match(/(20\d{2})\s*[-/–]\s*(\d{2,4})/);
  if (!m) return null;
  const start = +m[1];
  return `${start}-${String(start + 1).slice(-2)}`;
};

// Clean one value according to its field type → { value, valid, message }
const cleanValue = (field, raw) => {
  if (raw === null || raw === undefined || raw === "") return { value: null, valid: true, message: null };
  const [kind, arg] = field.type.split(":");
  switch (kind) {
    case "date": {
      const d = toIsoDate(raw);
      return d ? { value: d, valid: true, message: null } : { value: String(raw), valid: false, message: "Date could not be understood" };
    }
    case "amount": {
      const n = toAmount(raw);
      return n !== null ? { value: n, valid: true, message: null } : { value: String(raw), valid: false, message: "Amount could not be understood" };
    }
    case "int": {
      const n = toInt(raw);
      return n !== null ? { value: n, valid: true, message: null } : { value: String(raw), valid: false, message: "Number could not be understood" };
    }
    case "id":
      return checks[arg] ? checks[arg](raw) : { value: String(raw).trim(), valid: true, message: null };
    case "enum": {
      const match = matchEnum(arg, raw);
      return match ? { value: match, valid: true, message: null } : { value: String(raw).trim(), valid: false, message: "Not one of the usual values — please choose" };
    }
    case "turnover_list": {
      if (!Array.isArray(raw)) return { value: null, valid: false, message: "Turnover table could not be read" };
      const rows = raw
        .map((r) => ({ financial_year: normaliseFY(r?.financial_year), turnover_inr: toAmount(r?.turnover_inr) }))
        .filter((r) => r.financial_year && r.turnover_inr !== null);
      return rows.length ? { value: rows, valid: true, message: null } : { value: null, valid: false, message: "Turnover table could not be read" };
    }
    default:
      return { value: String(raw).trim().slice(0, 1000), valid: true, message: null };
  }
};

const readField = (answerFields, key) => {
  const entry = answerFields?.[key];
  if (entry && typeof entry === "object" && !Array.isArray(entry) && "value" in entry) {
    return { raw: entry.value, confidence: Number(entry.confidence) };
  }
  return { raw: entry ?? null, confidence: NaN };
};

const crossChecks = (byKey) => {
  const warnings = [];
  const gstin = byKey.gstin;
  const pan = byKey.pan;
  if (gstin?.valid && gstin.value && pan?.valid && pan.value && gstin.value.slice(2, 12) !== pan.value) {
    warnings.push({ field: "pan", message: "PAN does not match the PAN inside the GSTIN" });
  }
  const validTill = byKey.valid_till?.value;
  const issueDate = byKey.issue_date?.value;
  if (validTill && byKey.valid_till.valid) {
    if (validTill < new Date().toISOString().slice(0, 10)) warnings.push({ field: "valid_till", message: `This document expired on ${validTill}` });
    if (issueDate && byKey.issue_date.valid && validTill < issueDate) warnings.push({ field: "valid_till", message: "Valid-till date is before the issue date" });
  }
  return warnings;
};

const normaliseAnswer = (answer, hintType) => {
  const docType = DOC_TYPES[answer?.doc_type] ? answer.doc_type : (DOC_TYPES[hintType] ? hintType : "other");
  const type = DOC_TYPES[docType];
  const fields = [...type.fields, ...COMMON_FIELDS].map((f) => {
    const { raw, confidence } = readField(answer?.fields, f.key);
    const cleaned = cleanValue(f, raw);
    const conf = Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : null;
    return {
      key: f.key, label: f.label, type: f.type, target: f.target || null,
      value: cleaned.value, valid: cleaned.valid, message: cleaned.message,
      confidence: cleaned.value === null ? null : conf,
      needs_review: cleaned.value !== null && (!cleaned.valid || (conf !== null && conf < LOW_CONFIDENCE)),
    };
  });
  const byKey = Object.fromEntries(fields.map((f) => [f.key, f]));
  const docConf = Number(answer?.confidence);
  return {
    doc_type: docType,
    doc_type_label: type.label,
    category: type.category,
    confidence: Number.isFinite(docConf) ? Math.max(0, Math.min(1, docConf)) : null,
    fields,
    filled_count: fields.filter((f) => f.value !== null).length,
    warnings: crossChecks(byKey),
  };
};

const friendlyError = (err) => {
  if (err.kind === "auth") return "The saved AI key was rejected. An Org Admin can update it in Settings → AI Integration.";
  if (err.kind === "quota") return "The AI key's quota or rate limit is used up. Please fill the fields manually or try later.";
  if (err.kind === "timeout") return "The AI took too long to read this document. Please fill the fields manually or try again.";
  return "The AI could not read this document. Please fill the fields manually.";
};

// Main entry. Returns an object for the review screen; throws only for bad input.
const extractFromFile = async (user, file, hintType = null) => {
  if (!file) throw new AppError("Please attach a file", 400);
  if (hintType && !DOC_TYPES[hintType]) throw new AppError(`Unknown document type "${hintType}"`, 400);

  const config = await aiSettings.resolveConfig(user.orgId);
  if (!config.available) return { ai_enabled: false, ok: false, message: config.reason };

  if (!AI_READABLE.includes(file.mimetype)) {
    return { ai_enabled: true, ok: false, message: "AI can read PDF and image files only. Please fill the fields manually." };
  }

  try {
    aiSettings.checkLimit(config);
  } catch (err) {
    return { ai_enabled: true, ok: false, message: err.message };
  }

  let answer;
  try {
    answer = await providers.runJson({
      provider: config.provider, apiKey: config.apiKey, model: config.model,
      prompt: buildPrompt(hintType), file,
    });
  } catch (err) {
    console.error(`[crm-ai] extraction failed for org ${user.orgId}: ${err.kind || "error"}`);
    return { ai_enabled: true, ok: false, message: friendlyError(err) };
  }

  await aiSettings.recordUsage(config);
  return { ai_enabled: true, ok: true, source: config.source, provider: config.provider, ...normaliseAnswer(answer, hintType) };
};

const status = async (user) => {
  const config = await aiSettings.resolveConfig(user.orgId);
  return config.available
    ? { ai_enabled: true, source: config.source, provider: config.provider }
    : { ai_enabled: false, message: config.reason };
};

module.exports = { extractFromFile, status, normaliseAnswer, buildPrompt, cleanValue };