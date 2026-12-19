// modules/crm/documents/document.service.js
//
// Doc Library of a seller profile: documents with validity dates, the
// checklist of standard tender documents, expiring-soon list, and
// "apply" — save a document read by AI and put its values into the profile.

const AppError = require("../../../utils/appError");
const { CRMDocument, CRMDocChecklist } = require("./document.model");
const { CRMSellerProfile } = require("../profile/profile.model");
const { CRMContract } = require("../records/records.model");
const profileService = require("../profile/profile.service");
const { DEFAULT_CHECKLIST, checklistKeyFor } = require("./checklist.defaults");
const { VALIDITY, daysToExpiry, validityStatus, EXPIRING_DAYS } = require("./expiry");
const { DOC_TYPES } = require("../ai/docTypes");
const { nextCode } = require("../common/counter.model");
const { readFilter, assertCanRead, assertCanEdit, toObjectId } = require("../common/access");
const { createRecord, updateRecord, setArchived, getHistory, writeAudit, ACCESS_FIELDS } = require("../common/recordService");
const { cleanFields, listsNeeded } = require("../common/fieldRules");
const { fieldError } = require("../common/http");
const refLists = require("../refList/refList.service");

const ENTITY = "document";
const LABEL = "Document";

const DOC_RULES = {
  category: "enum:Doc_Category",
  document: "text:200",
  reference_no: "text:100",
  financial_year: "enum:Financial_Year",
  issue_date: "date",
  valid_till: "date",
  remarks: "text:1000",
};
const LABELS = {
  category: "Category", document: "Document", reference_no: "Reference no.", financial_year: "Financial year",
  issue_date: "Issue date", valid_till: "Valid till", remarks: "Remarks", file: "File",
};

// ── Input cleaning ──────────────────────────────────────────
const cleanFile = (f) => {
  if (f === null) return null;
  if (!f || typeof f !== "object") return undefined;
  const url = String(f.url || "");
  // Only files uploaded through POST /crm/files (our own storage) are accepted.
  if (!/^https:\/\/res\.cloudinary\.com\//.test(url)) throw fieldError({ file: "Upload the file first (POST /crm/files)" }, LABELS);
  return {
    url,
    public_id: f.public_id ? String(f.public_id) : null,
    resource_type: f.resource_type ? String(f.resource_type) : null,
    bytes: Number.isFinite(Number(f.bytes)) ? Number(f.bytes) : null,
    original_name: f.original_name ? String(f.original_name).slice(0, 200) : null,
    mimetype: f.mimetype ? String(f.mimetype).slice(0, 100) : null,
  };
};

const cleanDocInput = async (user, body = {}, { creating = false } = {}) => {
  const lists = (await refLists.getLists(user, listsNeeded(DOC_RULES))).lists;
  const { values, errors } = cleanFields(body, DOC_RULES, lists);
  if (creating || "category" in values) if (!values.category) errors.category = errors.category || "Choose a category";
  if (creating || "document" in values) if (!values.document) errors.document = errors.document || "Document name is required";
  if (values.issue_date && values.valid_till && values.valid_till < values.issue_date) errors.valid_till = "Valid till cannot be before the issue date";
  if ("is_mandatory" in body) values.is_mandatory = body.is_mandatory === true || body.is_mandatory === "true" || body.is_mandatory === "Yes";
  if ("checklist_key" in body) values.checklist_key = body.checklist_key ? String(body.checklist_key).slice(0, 60) : null;
  if ("ai_doc_type" in body) values.ai_doc_type = DOC_TYPES[body.ai_doc_type] ? body.ai_doc_type : null;
  if (Object.keys(errors).length) throw fieldError(errors, LABELS);
  if ("file" in body) {
    const file = cleanFile(body.file);
    if (file !== undefined) values.file = file;
  }
  return values;
};

// ── Views ───────────────────────────────────────────────────
const toView = (doc, now = new Date()) => {
  const d = doc.toObject ? doc.toObject() : doc;
  const { alerts_sent, ...rest } = d;
  return { ...rest, days_to_expiry: daysToExpiry(d.valid_till, now), validity_status: validityStatus(d.valid_till, now) };
};

const getChecklist = async (user) => {
  const own = await CRMDocChecklist.findOne({ org_id: toObjectId(user.orgId) }).lean();
  return { items: own?.items?.length ? own.items : DEFAULT_CHECKLIST, is_default: !own?.items?.length };
};

const setChecklist = async (user, body = {}) => {
  if (body.reset === true) {
    await CRMDocChecklist.deleteOne({ org_id: toObjectId(user.orgId) });
    return getChecklist(user);
  }
  if (!Array.isArray(body.items) || !body.items.length) throw new AppError("Send the full checklist as items: [{ category, document, is_mandatory }]", 400);
  const lists = (await refLists.getLists(user, ["Doc_Category"])).lists;
  const errors = {};
  const keys = new Set();
  const items = body.items.map((it, i) => {
    const document = String(it?.document || "").trim().slice(0, 200);
    const category = String(it?.category || "").trim();
    let key = String(it?.key || "").trim() || document.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);
    if (!document) errors[`items.${i}.document`] = "Document name is required";
    if (!lists.Doc_Category.includes(category)) errors[`items.${i}.category`] = "Choose a category";
    while (keys.has(key)) key = `${key}_${i}`;
    keys.add(key);
    return { key, category, document, is_mandatory: it?.is_mandatory !== false };
  });
  if (Object.keys(errors).length) throw fieldError(errors, {});
  await CRMDocChecklist.findOneAndUpdate(
    { org_id: toObjectId(user.orgId) },
    { $set: { items, updated_by: toObjectId(user.userId) } },
    { upsert: true }
  );
  return getChecklist(user);
};

// Checklist status + readiness numbers for one profile.
const readiness = (checklistItems, docs) => {
  const active = docs.filter((d) => d.record_status !== "Archived");
  const checklist = checklistItems.map((it) => {
    const matches = active.filter((d) => d.checklist_key === it.key);
    // Best document for the item: valid ones first, then the latest expiry.
    const rank = { [VALIDITY.VALID]: 0, [VALIDITY.NONE]: 1, [VALIDITY.EXPIRING]: 2, [VALIDITY.EXPIRED]: 3 };
    const best = [...matches].sort((a, b) => rank[a.validity_status] - rank[b.validity_status]
      || new Date(b.valid_till || 0) - new Date(a.valid_till || 0))[0];
    let status = "Missing";
    if (best) status = best.validity_status === VALIDITY.EXPIRED ? "Expired" : best.validity_status === VALIDITY.EXPIRING ? "Expiring" : "Available";
    return { ...it, status, document_id: best?._id || null, doc_code: best?.doc_code || null, count: matches.length };
  });
  const mandatory = checklist.filter((c) => c.is_mandatory);
  return {
    checklist,
    counts: {
      documents_on_file: active.length,
      statutory_documents: active.filter((d) => d.category === "Statutory / Registration").length,
      experience_documents: active.filter((d) => d.category === "Experience").length,
      with_valid_till: active.filter((d) => d.valid_till).length,
      with_file: active.filter((d) => d.file?.url).length,
      expired: active.filter((d) => d.validity_status === VALIDITY.EXPIRED).length,
      expiring: active.filter((d) => d.validity_status === VALIDITY.EXPIRING).length,
      mandatory_total: mandatory.length,
      mandatory_available: mandatory.filter((c) => c.status === "Available" || c.status === "Expiring").length,
      mandatory_missing: mandatory.filter((c) => c.status === "Missing").length,
    },
  };
};

// ── Loading ─────────────────────────────────────────────────
const loadDoc = async (user, id) => {
  const did = toObjectId(id);
  if (!did) throw new AppError(`${LABEL} not found`, 404);
  const doc = await CRMDocument.findOne({ _id: did, org_id: toObjectId(user.orgId) });
  assertCanRead(user, doc, LABEL);
  return doc;
};

// ── Public functions ────────────────────────────────────────
const listForProfile = async (user, profileId, { include_archived } = {}) => {
  const profile = await profileService.loadProfile(user, profileId);
  const docs = await CRMDocument.find(readFilter(user, { seller_profile_id: profile._id }))
    .sort({ category: 1, document: 1, valid_till: -1 }).lean();
  const contracts = await CRMContract.find({ _id: { $in: docs.map((d) => d.contract_id).filter(Boolean) } }).select("contract_code").lean();
  const views = docs.map((d) => ({ ...toView(d), contract_code: contracts.find((c) => String(c._id) === String(d.contract_id))?.contract_code || null }));
  const { items, is_default } = await getChecklist(user);
  const r = readiness(items, views);
  return {
    profile: { _id: profile._id, profile_code: profile.profile_code, legal_name: profile.legal_name },
    documents: include_archived === "true" ? views : views.filter((d) => d.record_status !== "Archived"),
    checklist: r.checklist,
    checklist_is_default: is_default,
    counts: r.counts,
  };
};

// Readiness numbers only (used on the profile page).
const readinessForProfile = async (user, profileDoc) => {
  const docs = await CRMDocument.find(readFilter(user, { seller_profile_id: profileDoc._id }))
    .select("checklist_key category valid_till file record_status doc_code").lean();
  const { items } = await getChecklist(user);
  return readiness(items, docs.map((d) => toView(d))).counts;
};

const newDocCode = (user) => nextCode(toObjectId(user.orgId), ENTITY, "D", 4);

// Phase 2: a document can prove a contract (work order, completion certificate).
const contractLink = async (profile, raw) => {
  if (!raw) return null;
  const id = toObjectId(raw);
  const c = id && (await CRMContract.findOne({ _id: id, seller_profile_id: profile._id }).select("_id").lean());
  if (!c) throw fieldError({ contract_id: "Choose a contract of this profile" }, LABELS);
  return c._id;
};

// Save an already-checked document linked to a contract (used by the work-order flow).
const createLinkedDocument = async (user, profile, values, contractId, reason) => {
  const doc = await createRecord({
    Model: CRMDocument, entityType: ENTITY, user, companyId: profile.company_id,
    data: { visibility: profile.visibility, ...values, doc_code: await newDocCode(user), seller_profile_id: profile._id, contract_id: contractId },
    reason: reason || "Added to Doc Library",
  });
  return toView(doc);
};

const createDocument = async (user, profileId, body = {}) => {
  const profile = await profileService.loadProfile(user, profileId);
  assertCanEdit(user, profile, "Seller profile");
  const values = await cleanDocInput(user, body, { creating: true });
  if (body.contract_id) values.contract_id = await contractLink(profile, body.contract_id);
  const access = {};
  for (const f of ACCESS_FIELDS) if (f in body) access[f] = body[f];
  const doc = await createRecord({
    Model: CRMDocument, entityType: ENTITY, user, companyId: profile.company_id,
    data: {
      visibility: profile.visibility, ...values, ...access,
      doc_code: await newDocCode(user), seller_profile_id: profile._id,
    },
    reason: body.change_reason || "Added to Doc Library",
  });
  return toView(doc);
};

const updateDocument = async (user, id, body = {}) => {
  const doc = await loadDoc(user, id);
  const values = await cleanDocInput(user, body);
  if ("contract_id" in body) {
    const profile = await CRMSellerProfile.findById(doc.seller_profile_id).select("_id").lean();
    values.contract_id = await contractLink(profile, body.contract_id);
  }
  const oldValid = doc.valid_till ? doc.valid_till.getTime() : null;
  const access = {};
  for (const f of ACCESS_FIELDS) if (f in body) access[f] = body[f];
  const { doc: saved, changed } = await updateRecord({
    doc, entityType: ENTITY, user, body: { ...values, ...access },
    allowedFields: [...Object.keys(DOC_RULES), "is_mandatory", "checklist_key", "ai_doc_type", "file", "contract_id"],
    reason: body.change_reason, label: LABEL,
  });
  // A new validity date starts the reminders again.
  const newValid = saved.valid_till ? saved.valid_till.getTime() : null;
  if (changed && oldValid !== newValid && saved.alerts_sent?.length) {
    saved.alerts_sent = [];
    await saved.save();
  }
  return { document: toView(saved), changed };
};

const archiveDocument = async (user, id, { archived = true, change_reason } = {}) => {
  const doc = await loadDoc(user, id);
  return toView(await setArchived({ doc, entityType: ENTITY, user, archived: archived !== false, reason: change_reason, label: LABEL }));
};

const documentHistory = async (user, id, limit) => {
  const doc = await loadDoc(user, id);
  return getHistory({ user, entityType: ENTITY, doc, limit });
};

// Documents expiring within `days` (default 30) or already expired, across profiles the user can see.
const expiring = async (user, { days, include_expired = "true" } = {}) => {
  const n = Math.min(Math.max(parseInt(days, 10) || EXPIRING_DAYS, 1), 365);
  const limitDate = new Date(Date.now() + (n + 1) * 24 * 60 * 60 * 1000);
  const docs = await CRMDocument.find(readFilter(user, { record_status: "Active", valid_till: { $ne: null, $lte: limitDate } }))
    .sort({ valid_till: 1 }).limit(500).lean();
  const profiles = await CRMSellerProfile.find({ _id: { $in: docs.map((d) => d.seller_profile_id) } }).select("profile_code legal_name").lean();
  return docs
    .map((d) => toView(d))
    .filter((d) => d.days_to_expiry !== null && d.days_to_expiry <= n && (include_expired === "true" || d.days_to_expiry >= 0))
    .map((d) => {
      const p = profiles.find((x) => String(x._id) === String(d.seller_profile_id));
      return { ...d, profile_code: p?.profile_code || null, legal_name: p?.legal_name || null };
    });
};

// ── Apply a document read by AI ─────────────────────────────
// body: {
//   document: { category, document, reference_no, issue_date, valid_till, financial_year, file, ai_doc_type, checklist_key, remarks },
//   profile_values: { gstin: "...", pan: "...", ... }   — only the ones the user ticked
//   turnover: [{ financial_year, turnover_inr }]          — rows to add or replace
// }
// Saves the document, then updates the profile (one audit entry: "From document D-0007").
const applyDocument = async (user, profileId, body = {}) => {
  const profile = await profileService.loadProfile(user, profileId);
  assertCanEdit(user, profile, "Seller profile");

  const docInput = { ...(body.document || {}) };
  if (docInput.ai_doc_type && !docInput.checklist_key) {
    const aiValues = { ...(body.ai_values || {}), ...(body.profile_values || {}) };
    if (Array.isArray(aiValues.iso_certifications)) aiValues.iso_standard = aiValues.iso_certifications.join(",");
    docInput.checklist_key = checklistKeyFor(docInput.ai_doc_type, aiValues);
  }
  if (docInput.ai_doc_type && !docInput.category) docInput.category = DOC_TYPES[docInput.ai_doc_type]?.category;
  if (docInput.ai_doc_type && !docInput.document) docInput.document = DOC_TYPES[docInput.ai_doc_type]?.label;

  // Check everything before saving anything.
  const docValues = await cleanDocInput(user, docInput, { creating: true });
  const pv = body.profile_values && typeof body.profile_values === "object" ? body.profile_values : {};
  const unknown = Object.keys(pv).filter((k) => !profileService.PROFILE_RULES[k]);
  if (unknown.length) throw new AppError(`These are not profile fields: ${unknown.join(", ")}`, 400);
  const profileValues = await profileService.cleanProfileInput(user, pv);
  if ("legal_name" in profileValues && !profileValues.legal_name) delete profileValues.legal_name;
  // ISO certificates add to the list instead of replacing it.
  if (profileValues.iso_certifications) {
    profileValues.iso_certifications = [...new Set([...(profile.iso_certifications || []), ...profileValues.iso_certifications])];
  }
  const newTurnover = Array.isArray(body.turnover) && body.turnover.length ? profileService.cleanTurnover(body.turnover) : [];

  const doc = await createRecord({
    Model: CRMDocument, entityType: ENTITY, user, companyId: profile.company_id,
    data: { visibility: profile.visibility, ...docValues, doc_code: await newDocCode(user), seller_profile_id: profile._id },
    reason: body.change_reason || "Read with AI and added to Doc Library",
  });

  const update = { ...profileValues };
  if (newTurnover.length) {
    const byYear = new Map((profile.turnover || []).map((r) => [r.financial_year, r.toObject ? r.toObject() : r]));
    for (const r of newTurnover) byYear.set(r.financial_year, { ...r, source_doc_id: doc._id });
    update.turnover = [...byYear.values()].sort((a, b) => b.financial_year.localeCompare(a.financial_year));
  }

  let changed = false;
  let saved = profile;
  if (Object.keys(update).length) {
    ({ doc: saved, changed } = await updateRecord({
      doc: profile, entityType: profileService.ENTITY, user, body: update,
      allowedFields: [...Object.keys(profileService.PROFILE_RULES), "turnover"],
      reason: `From document ${doc.doc_code}`, label: "Seller profile",
    }));
  }

  return {
    document: toView(doc),
    profile: profileService.toView(saved),
    profile_changed: changed,
    fields_applied: Object.keys(profileValues),
    turnover_years_applied: newTurnover.map((r) => r.financial_year),
  };
};

module.exports = {
  ENTITY, DOC_RULES, cleanDocInput, toView, readiness,
  getChecklist, setChecklist, listForProfile, readinessForProfile,
  createDocument, updateDocument, archiveDocument, documentHistory, expiring, applyDocument, createLinkedDocument,
  writeAudit,
};