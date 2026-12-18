// modules/crm/profile/profile.service.js
//
// Seller Company Profile: one per HRMS company. The HRMS company is only
// read (to fill the first values), never changed.

const AppError = require("../../../utils/appError");
const Company = require("../../company/models/company.model");
const User = require("../../auth/models/user.model");
const { CRMSellerProfile, CONTACT_ROLES, PROFILE_STATUS } = require("./profile.model");
const { nextCode } = require("../common/counter.model");
const { readFilter, assertCanRead, isOrgAdmin, isCompanyAdmin, toObjectId } = require("../common/access");
const { createRecord, updateRecord, setArchived, getHistory, ACCESS_FIELDS } = require("../common/recordService");
const { cleanFields, listsNeeded } = require("../common/fieldRules");
const { fieldError } = require("../common/http");
const refLists = require("../refList/refList.service");

const ENTITY = "seller_profile";
const LABEL = "Seller profile";

// Field → type (see common/fieldRules.js). Order = order on the form.
const PROFILE_RULES = {
  legal_name: "text:200",
  constitution: "enum:Constitution",
  date_of_incorporation: "date",
  cin: "id:cin",
  registered_address: "text:1000",
  branch_address: "text:1000",
  website: "url",
  official_email: "email",
  nature_of_business: "text:1000",
  udyam_no: "id:udyam",
  msme_category: "enum:MSME_Category",
  startup_recognition: "text:50",
  pan: "id:pan",
  gstin: "id:gstin",
  epf_code: "text:30",
  esic_code: "text:30",
  labour_licence_no: "text:40",
  shops_licence_no: "text:40",
  iso_certifications: "enumlist:ISO_Standard",
  gem_seller_id: "text:40",
  net_worth_inr: "amount",
  solvency_certificate_value_inr: "amount",
  emd_mode: "enum:EMD_Mode",
  bank_name: "text:100",
  bank_account_no: "text:30",
  bank_ifsc: "id:ifsc",
  profile_status: "enum:Profile_Status",
  remarks: "text:1000",
};

const LABELS = {
  legal_name: "Legal name", constitution: "Constitution", date_of_incorporation: "Date of incorporation",
  cin: "CIN / LLPIN", registered_address: "Registered address", branch_address: "Branch address",
  website: "Website", official_email: "Official email", nature_of_business: "Nature of business",
  udyam_no: "Udyam no.", msme_category: "MSME category", startup_recognition: "Startup recognition",
  pan: "PAN", gstin: "GSTIN", epf_code: "EPF code", esic_code: "ESIC code", labour_licence_no: "Labour licence no.",
  shops_licence_no: "Shops & establishment no.", iso_certifications: "ISO certifications", gem_seller_id: "GeM seller ID",
  net_worth_inr: "Net worth", solvency_certificate_value_inr: "Solvency value", emd_mode: "EMD mode",
  bank_name: "Bank name", bank_account_no: "Account no.", bank_ifsc: "IFSC", profile_status: "Profile status",
  remarks: "Remarks", turnover: "Turnover", contacts: "Contacts",
};

// Fields counted for "profile complete %".
const COMPLETION_FIELDS = [
  "legal_name", "constitution", "date_of_incorporation", "cin", "registered_address", "website", "official_email",
  "nature_of_business", "udyam_no", "msme_category", "pan", "gstin", "epf_code", "esic_code", "labour_licence_no",
  "shops_licence_no", "iso_certifications", "gem_seller_id", "net_worth_inr", "solvency_certificate_value_inr",
  "emd_mode", "bank_name", "bank_account_no", "bank_ifsc",
];

const getListsFor = async (user, rules) => (await refLists.getLists(user, listsNeeded(rules))).lists;

// Clean profile fields from a request body. Throws a 400 with field errors.
const cleanProfileInput = async (user, body = {}) => {
  const lists = await getListsFor(user, PROFILE_RULES);
  const { values, errors } = cleanFields(body, PROFILE_RULES, lists);
  if ("legal_name" in values && !values.legal_name) errors.legal_name = "Legal name is required";
  if (Object.keys(errors).length) throw fieldError(errors, LABELS);
  return values;
};

// ── Turnover and contacts ───────────────────────────────────
const cleanTurnover = (rows) => {
  if (!Array.isArray(rows)) throw new AppError("Turnover must be a list of { financial_year, turnover_inr }", 400);
  const errors = {};
  const seen = new Set();
  const out = rows.map((r, i) => {
    const fy = String(r?.financial_year || "").trim();
    const amount = cleanFields({ v: r?.turnover_inr }, { v: "amount" }).values.v;
    if (!/^\d{4}-\d{2}$/.test(fy) || Number(fy.slice(5)) !== (Number(fy.slice(0, 4)) + 1) % 100) {
      errors[`turnover.${i}.financial_year`] = "Financial year must look like 2024-25";
    } else if (seen.has(fy)) {
      errors[`turnover.${i}.financial_year`] = `${fy} is entered twice`;
    }
    seen.add(fy);
    if (amount === undefined || amount === null) errors[`turnover.${i}.turnover_inr`] = "Enter the turnover amount";
    return { financial_year: fy, turnover_inr: amount, source_doc_id: toObjectId(r?.source_doc_id) };
  });
  if (Object.keys(errors).length) throw fieldError(errors, {});
  return out.sort((a, b) => b.financial_year.localeCompare(a.financial_year));
};

const cleanContacts = (rows) => {
  if (!Array.isArray(rows)) throw new AppError("Contacts must be a list", 400);
  const errors = {};
  const out = rows.map((r, i) => {
    const c = {
      contact_role: String(r?.contact_role || "").trim(),
      person_name: String(r?.person_name || "").trim().slice(0, 150),
      designation: String(r?.designation || "").trim().slice(0, 100),
      phone: String(r?.phone || "").trim(),
      email: String(r?.email || "").trim().toLowerCase(),
    };
    if (r?._id && toObjectId(r._id)) c._id = toObjectId(r._id);
    if (!CONTACT_ROLES.includes(c.contact_role)) errors[`contacts.${i}.contact_role`] = `Role must be one of: ${CONTACT_ROLES.join(", ")}`;
    if (!c.person_name) errors[`contacts.${i}.person_name`] = "Name is required";
    if (c.phone && !/^[+0-9][0-9 -]{6,18}$/.test(c.phone)) errors[`contacts.${i}.phone`] = "Phone number looks wrong";
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) errors[`contacts.${i}.email`] = "Email looks wrong";
    return c;
  });
  if (Object.keys(errors).length) throw fieldError(errors, {});
  return out;
};

// ── Read helpers ────────────────────────────────────────────
const filled = (v) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== "");

const summary = (p) => {
  const turnover = [...(p.turnover || [])].sort((a, b) => b.financial_year.localeCompare(a.financial_year));
  const last3 = turnover.slice(0, 3);
  const avg = last3.length ? Math.round((last3.reduce((s, r) => s + (r.turnover_inr || 0), 0) / last3.length) * 100) / 100 : null;
  const rolesFilled = new Set((p.contacts || []).map((c) => c.contact_role));

  const total = COMPLETION_FIELDS.length + 3 + CONTACT_ROLES.length;
  const done = COMPLETION_FIELDS.filter((f) => filled(p[f])).length + Math.min(turnover.length, 3) + rolesFilled.size;

  return {
    average_turnover_last3: avg,
    turnover_years_counted: last3.map((r) => r.financial_year),
    completion_percent: Math.round((done / total) * 100),
    missing_contact_roles: CONTACT_ROLES.filter((r) => !rolesFilled.has(r)),
  };
};

const toView = (doc) => {
  const p = doc.toObject ? doc.toObject() : doc;
  p.turnover = [...(p.turnover || [])].sort((a, b) => b.financial_year.localeCompare(a.financial_year));
  return { ...p, summary: summary(p) };
};

const loadProfile = async (user, id) => {
  const pid = toObjectId(id);
  if (!pid) throw new AppError(`${LABEL} not found`, 404);
  const doc = await CRMSellerProfile.findOne({ _id: pid, org_id: toObjectId(user.orgId) });
  assertCanRead(user, doc, LABEL);
  return doc;
};

// Companies the user may build a profile for (org admin: all; others: their own).
const companyFilter = (user) => {
  const base = { org_id: toObjectId(user.orgId), is_deleted: { $ne: true } };
  if (isOrgAdmin(user)) return base;
  if (user.companyId) return { ...base, _id: toObjectId(user.companyId) };
  return base;
};

// ── Public functions ────────────────────────────────────────
const listCompanies = async (user) => {
  if (!user?.orgId) throw new AppError("Organisation context is required", 403);
  const companies = await Company.find(companyFilter(user)).select("company_name company_code status").sort({ company_name: 1 }).lean();
  const profiles = await CRMSellerProfile.find({
    org_id: toObjectId(user.orgId),
    company_id: { $in: companies.map((c) => c._id) },
  }).select("company_id profile_code profile_status record_status legal_name visibility org_id responsible_owner collaborators observers created_by").lean();

  const { canRead } = require("../common/access");
  return companies.map((c) => {
    const p = profiles.find((x) => String(x.company_id) === String(c._id));
    return {
      company_id: c._id,
      company_name: c.company_name,
      company_code: c.company_code,
      company_status: c.status,
      profile: p && canRead(user, p)
        ? { _id: p._id, profile_code: p.profile_code, profile_status: p.profile_status, record_status: p.record_status, legal_name: p.legal_name }
        : p ? { exists: true, hidden: true } : null,
    };
  });
};

const listProfiles = async (user, { include_archived } = {}) => {
  const extra = include_archived === "true" ? {} : { record_status: { $ne: "Archived" } };
  const docs = await CRMSellerProfile.find(readFilter(user, extra)).sort({ profile_code: 1 }).lean();
  const companies = await Company.find({ _id: { $in: docs.map((d) => d.company_id) } }).select("company_name").lean();
  return docs.map((d) => ({
    ...toView(d),
    company_name: companies.find((c) => String(c._id) === String(d.company_id))?.company_name || null,
  }));
};

// Address text from the HRMS company record.
// Only when it has more than the default country, so "India" alone is not copied.
const addressText = (a) => (a && (a.street || a.city || a.pincode) ? [a.street, a.city, a.state, a.pincode, a.country].filter(Boolean).join(", ") : "");

const createProfile = async (user, body = {}) => {
  const companyId = toObjectId(body.company_id);
  if (!companyId) throw fieldError({ company_id: "Choose a company" }, {});

  const company = await Company.findOne({ ...companyFilter(user), _id: companyId }).lean();
  if (!company) throw new AppError("Company not found", 404);
  if (!isOrgAdmin(user) && isCompanyAdmin(user) && String(user.companyId) !== String(companyId)) {
    throw new AppError("You can create a profile only for your own company", 403);
  }

  const existing = await CRMSellerProfile.findOne({ org_id: toObjectId(user.orgId), company_id: companyId }).select("_id profile_code record_status").lean();
  if (existing) {
    const err = new AppError(`This company already has a seller profile (${existing.profile_code})${existing.record_status === "Archived" ? " — it is archived; restore it instead" : ""}`, 409);
    throw err;
  }

  // First values come from the HRMS company; anything in the body wins.
  const fromCompany = {
    legal_name: company.company_name || "",
    gstin: company.gst || "",
    pan: company.pan || "",
    cin: company.cin || "",
    epf_code: company.epfo || company.pf_registration || "",
    esic_code: company.esic || company.esic_registration || "",
    official_email: company.company_email || "",
    registered_address: addressText(company.registered_address) || addressText(company.address),
  };
  // HRMS values that fail our checks are left out instead of blocking creation.
  const lists = await getListsFor(user, PROFILE_RULES);
  const seeded = cleanFields(fromCompany, PROFILE_RULES, lists).values;
  const given = await cleanProfileInput(user, body);
  const data = { ...seeded, ...given };
  if (!data.legal_name) throw fieldError({ legal_name: "Legal name is required" }, LABELS);

  const accessInput = {};
  for (const f of ACCESS_FIELDS) if (f in body) accessInput[f] = body[f];

  let doc;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const profile_code = await nextCode(toObjectId(user.orgId), ENTITY, "SP", 3);
      doc = await createRecord({
        Model: CRMSellerProfile, entityType: ENTITY, user, companyId,
        data: { ...data, ...accessInput, profile_code, profile_status: data.profile_status || "Draft" },
        reason: "Profile created from company",
      });
      break;
    } catch (err) {
      // Two people creating at the same moment: the unique index stops the second.
      if (err?.code === 11000 && /company_id/.test(err.message)) throw new AppError("This company already has a seller profile", 409);
      if (err?.code !== 11000 || attempt === 2) throw err;
    }
  }
  return toView(doc);
};

const getProfile = async (user, id) => toView(await loadProfile(user, id));

const updateProfile = async (user, id, body = {}) => {
  const doc = await loadProfile(user, id);
  const values = await cleanProfileInput(user, body);
  const access = {};
  for (const f of ACCESS_FIELDS) if (f in body) access[f] = body[f];
  const { doc: saved, changed } = await updateRecord({
    doc, entityType: ENTITY, user, body: { ...values, ...access },
    allowedFields: Object.keys(PROFILE_RULES), reason: body.change_reason, label: LABEL,
  });
  return { profile: toView(saved), changed };
};

const setTurnover = async (user, id, body = {}) => {
  const doc = await loadProfile(user, id);
  const turnover = cleanTurnover(body.turnover);
  const { doc: saved, changed } = await updateRecord({
    doc, entityType: ENTITY, user, body: { turnover }, allowedFields: ["turnover"], reason: body.change_reason, label: LABEL,
  });
  return { profile: toView(saved), changed };
};

const setContacts = async (user, id, body = {}) => {
  const doc = await loadProfile(user, id);
  const contacts = cleanContacts(body.contacts);
  const { doc: saved, changed } = await updateRecord({
    doc, entityType: ENTITY, user, body: { contacts }, allowedFields: ["contacts"], reason: body.change_reason, label: LABEL,
  });
  return { profile: toView(saved), changed };
};

const archiveProfile = async (user, id, { archived = true, change_reason } = {}) => {
  const doc = await loadProfile(user, id);
  return toView(await setArchived({ doc, entityType: ENTITY, user, archived: archived !== false, reason: change_reason, label: LABEL }));
};

const profileHistory = async (user, id, limit) => {
  const doc = await loadProfile(user, id);
  return getHistory({ user, entityType: ENTITY, doc, limit });
};

// People of the organisation, for owner / collaborator / observer pickers.
const listUsers = async (user) => {
  if (!user?.orgId) throw new AppError("Organisation context is required", 403);
  return User.find({ org_id: toObjectId(user.orgId), is_deleted: { $ne: true }, status: { $ne: "BLOCKED" } })
    .select("name email company_id")
    .sort({ name: 1 })
    .limit(1000)
    .lean();
};

module.exports = {
  ENTITY, LABELS, PROFILE_RULES, PROFILE_STATUS, CONTACT_ROLES,
  cleanProfileInput, cleanTurnover, cleanContacts, summary, toView, loadProfile,
  listCompanies, listProfiles, createProfile, getProfile, updateProfile, setTurnover, setContacts,
  archiveProfile, profileHistory, listUsers,
};