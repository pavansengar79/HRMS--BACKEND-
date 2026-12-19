// modules/crm/records/records.service.js
//
// Catalogue items, customers and contracts of a seller profile.
// The three work the same way (list, add, change, archive, history),
// so they share one set of functions driven by a small config each.

const AppError = require("../../../utils/appError");
const { CRMCatalogueItem, CRMCustomer, CRMContract, nameKey } = require("./records.model");
const profileService = require("../profile/profile.service");
const { CRMDocument } = require("../documents/document.model");
const { daysToExpiry, validityStatus } = require("../documents/expiry");
const { nextCode } = require("../common/counter.model");
const { readFilter, assertCanRead, assertCanEdit, toObjectId } = require("../common/access");
const { createRecord, updateRecord, setArchived, getHistory, ACCESS_FIELDS } = require("../common/recordService");
const { cleanFields, listsNeeded } = require("../common/fieldRules");
const { fieldError } = require("../common/http");
const refLists = require("../refList/refList.service");

const DAY = 24 * 60 * 60 * 1000;

// ── Config per entity ───────────────────────────────────────
const KINDS = {
  catalogue: {
    Model: CRMCatalogueItem, entity: "catalogue_item", label: "Catalogue item",
    codeField: "item_code", prefix: "IT", pad: 3, nameField: "item_name",
    rules: {
      item_type: "enum:Item_Type", category: "enum:Project_Category", sub_category: "text:100",
      item_name: "text:200", description: "text:2000", sac_hsn_code: "sac", unit_of_measure: "enum:Unit_of_Measure",
      base_rate_inr: "amount", gst_rate: "enum:GST_Rate", tender_keywords: "textlist:40", remarks: "text:1000",
      record_status: "enum:Record_Status_Active",
    },
    required: ["item_type", "category", "item_name"],
    labels: {
      item_type: "Item type", category: "Category", sub_category: "Sub-category", item_name: "Item name",
      description: "Description", sac_hsn_code: "SAC / HSN", unit_of_measure: "Unit", base_rate_inr: "Base rate",
      gst_rate: "GST rate", tender_keywords: "Tender keywords", remarks: "Remarks", record_status: "Status",
    },
    sort: { category: 1, item_name: 1 },
    search: ["item_name", "sub_category", "description", "tender_keywords", "item_code"],
  },
  customers: {
    Model: CRMCustomer, entity: "customer", label: "Customer",
    codeField: "customer_code", prefix: "CU", pad: 3, nameField: "customer_name",
    rules: {
      customer_name: "text:200", customer_type: "enum:Customer_Type", sector: "enum:Client_Sector", industry: "text:100",
      state: "enum:State_UT", contact_person: "text:150", contact_phone: "phone", contact_email: "email",
      gstin: "id:gstin", address: "text:1000", remarks: "text:1000", record_status: "enum:Record_Status_Active",
    },
    required: ["customer_name"],
    labels: {
      customer_name: "Customer name", customer_type: "Customer type", sector: "Sector", industry: "Industry",
      state: "State", contact_person: "Contact person", contact_phone: "Phone", contact_email: "Email",
      gstin: "GSTIN", address: "Address", remarks: "Remarks", record_status: "Status",
    },
    sort: { customer_name: 1 },
    search: ["customer_name", "contact_person", "state", "industry", "customer_code"],
  },
  contracts: {
    Model: CRMContract, entity: "contract", label: "Contract",
    codeField: "contract_code", prefix: "CT", pad: 3, nameField: null,
    rules: {
      customer_id: "ref", catalogue_item_id: "ref", year: "int", project_category: "enum:Project_Category",
      location: "text:200", work_order_no: "text:150", work_specifications: "text:4000", delivery_scope_persons: "int",
      start_date: "date", end_date: "date", contract_value_inr: "amount", delivered_value_inr: "amount",
      status: "enum:Contract_Status", remarks: "text:1000", record_status: "enum:Record_Status_Active",
    },
    required: ["customer_id", "project_category", "start_date", "status"],
    labels: {
      customer_id: "Customer", catalogue_item_id: "Catalogue item", year: "Year", project_category: "Project category",
      location: "Location", work_order_no: "Work order no.", work_specifications: "Scope of work",
      delivery_scope_persons: "Team size (persons)", start_date: "Start date", end_date: "End date",
      contract_value_inr: "Contract value", delivered_value_inr: "Delivered value", status: "Status",
      remarks: "Remarks", record_status: "Status",
    },
    sort: { start_date: -1, contract_code: -1 },
    search: ["work_order_no", "work_specifications", "location", "contract_code"],
  },
};

// Active / Inactive only — archiving has its own action.
const EXTRA_LISTS = { Record_Status_Active: ["Active", "Inactive"] };

const kindOf = (kind) => {
  const k = KINDS[kind];
  if (!k) throw new AppError("Unknown CRM record type", 404);
  return k;
};

// Months between two dates (both days counted), to one decimal:
// 30-Mar-2020 → 31-Mar-2023 = 36.0, 01-Apr-2025 → 31-Mar-2027 = 24.0
const monthsBetween = (start, end) => {
  if (!start || !end) return null;
  const days = (new Date(end) - new Date(start)) / DAY + 1;
  return Math.max(0, Math.round((days / 30.4375) * 10) / 10);
};

// ── Input cleaning ──────────────────────────────────────────
const clean = async (user, k, profile, body = {}, { creating = false, current = null, skipRequired = [] } = {}) => {
  const rules = Object.fromEntries(Object.entries(k.rules).filter(([, t]) => t !== "ref"));
  const lists = { ...(await refLists.getLists(user, listsNeeded(rules).filter((n) => !EXTRA_LISTS[n]))).lists, ...EXTRA_LISTS };
  const { values, errors } = cleanFields(body, rules, lists);

  // Links to other records of the same profile
  if (k.rules.customer_id && "customer_id" in body) {
    const id = toObjectId(body.customer_id);
    const c = id && (await CRMCustomer.findOne({ _id: id, seller_profile_id: profile._id, org_id: profile.org_id }).select("_id record_status").lean());
    if (!c) errors.customer_id = "Choose a customer of this profile";
    else if (c.record_status === "Archived") errors.customer_id = "This customer is archived";
    else values.customer_id = c._id;
  }
  if (k.rules.catalogue_item_id && "catalogue_item_id" in body) {
    if (!body.catalogue_item_id) values.catalogue_item_id = null;
    else {
      const id = toObjectId(body.catalogue_item_id);
      const it = id && (await CRMCatalogueItem.findOne({ _id: id, seller_profile_id: profile._id, org_id: profile.org_id }).select("_id").lean());
      if (!it) errors.catalogue_item_id = "Choose a catalogue item of this profile";
      else values.catalogue_item_id = it._id;
    }
  }

  // Required fields (on create, or when cleared)
  for (const f of k.required) {
    if (skipRequired.includes(f)) continue;
    const has = f in values ? values[f] !== null && values[f] !== "" : !creating && current?.[f] !== undefined && current?.[f] !== null;
    if (!has && !errors[f]) errors[f] = `${k.labels[f]} is required`;
  }

  // Contracts: dates in order, year from the start date
  if (k.entity === "contract") {
    const start = "start_date" in values ? values.start_date : current?.start_date;
    const end = "end_date" in values ? values.end_date : current?.end_date;
    if (start && end && end < start) errors.end_date = "End date cannot be before the start date";
    if (values.year !== undefined && values.year !== null && (values.year < 1950 || values.year > 2100)) errors.year = "Year looks wrong";
  }

  // Names must be unique inside the profile (archived ones too, so they can be restored)
  if (k.nameField && values[k.nameField]) {
    const key = nameKey(values[k.nameField]);
    const dup = await k.Model.findOne({
      seller_profile_id: profile._id, name_key: key, ...(current ? { _id: { $ne: current._id } } : {}),
    }).select(`${k.codeField} record_status`).lean();
    if (dup) errors[k.nameField] = `Already added as ${dup[k.codeField]}${dup.record_status === "Archived" ? " (archived — restore it)" : ""}`;
    values.name_key = key;
  }

  if (Object.keys(errors).length) throw fieldError(errors, k.labels);

  // Derived contract fields
  if (k.entity === "contract") {
    const start = "start_date" in values ? values.start_date : current?.start_date;
    const end = "end_date" in values ? values.end_date : current?.end_date;
    if ("start_date" in values || "end_date" in values) values.duration_months = monthsBetween(start, end);
    // Year defaults to the start year
    const noYear = !("year" in values) || values.year === null;
    if (noYear && start && (creating || current?.year === null || current?.year === undefined)) values.year = new Date(start).getUTCFullYear();
  }
  return values;
};

const accessFrom = (body = {}) => {
  const access = {};
  for (const f of ACCESS_FIELDS) if (f in body) access[f] = body[f];
  return access;
};

// ── Views ───────────────────────────────────────────────────
const contractView = (c, customers = [], items = []) => {
  const cu = customers.find((x) => String(x._id) === String(c.customer_id));
  const it = items.find((x) => String(x._id) === String(c.catalogue_item_id));
  return {
    ...c,
    customer_name: cu?.customer_name || null,
    customer_code: cu?.customer_code || null,
    item_name: it?.item_name || null,
    item_code: it?.item_code || null,
  };
};

// Counts from contracts, for customers and catalogue items.
const withCounts = (kind, docs, contracts) => docs.map((d) => {
  const key = kind === "customers" ? "customer_id" : "catalogue_item_id";
  const mine = contracts.filter((c) => String(c[key]) === String(d._id));
  const value = mine.reduce((s, c) => s + (c.contract_value_inr || 0), 0);
  return kind === "customers"
    ? { ...d, total_contracts: mine.length, total_contract_value_inr: value, running_contracts: mine.filter((c) => c.status === "Running").length }
    : { ...d, contracts_executed: mine.length, total_value_executed_inr: value };
});

const activeContracts = (user, profileId) =>
  CRMContract.find(readFilter(user, { seller_profile_id: profileId, record_status: { $ne: "Archived" } }))
    .select("customer_id catalogue_item_id contract_value_inr delivered_value_inr status project_category start_date end_date duration_months year contract_code work_order_no record_status")
    .lean();

// ── Public functions ────────────────────────────────────────
const list = async (user, kind, profileId, query = {}) => {
  const k = kindOf(kind);
  const profile = await profileService.loadProfile(user, profileId);
  const filter = { seller_profile_id: profile._id };
  if (query.include_archived !== "true") filter.record_status = { $ne: "Archived" };
  if (kind === "contracts") {
    if (query.status) filter.status = String(query.status);
    if (query.category) filter.project_category = String(query.category);
    if (query.customer_id && toObjectId(query.customer_id)) filter.customer_id = toObjectId(query.customer_id);
    if (query.catalogue_item_id && toObjectId(query.catalogue_item_id)) filter.catalogue_item_id = toObjectId(query.catalogue_item_id);
    if (query.year && Number(query.year)) filter.year = Number(query.year);
  }
  if (kind === "catalogue" && query.category) filter.category = String(query.category);
  if (kind === "customers" && query.customer_type) filter.customer_type = String(query.customer_type);
  if (query.q) {
    const rx = new RegExp(String(query.q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 100), "i");
    filter.$or = k.search.map((f) => ({ [f]: rx }));
  }
  const docs = await k.Model.find(readFilter(user, filter)).sort(k.sort).limit(2000).lean();

  if (kind === "contracts") {
    const [customers, items] = await Promise.all([
      CRMCustomer.find({ _id: { $in: docs.map((d) => d.customer_id) } }).select("customer_name customer_code").lean(),
      CRMCatalogueItem.find({ _id: { $in: docs.map((d) => d.catalogue_item_id).filter(Boolean) } }).select("item_name item_code").lean(),
    ]);
    return docs.map((d) => contractView(d, customers, items));
  }
  return withCounts(kind, docs, await activeContracts(user, profile._id));
};

const load = async (user, kind, id) => {
  const k = kindOf(kind);
  const rid = toObjectId(id);
  if (!rid) throw new AppError(`${k.label} not found`, 404);
  const doc = await k.Model.findOne({ _id: rid, org_id: toObjectId(user.orgId) });
  assertCanRead(user, doc, k.label);
  return doc;
};

const getOne = async (user, kind, id) => {
  const doc = (await load(user, kind, id)).toObject();
  if (kind === "contracts") {
    const [customers, items, docs] = await Promise.all([
      CRMCustomer.find({ _id: doc.customer_id }).select("customer_name customer_code").lean(),
      doc.catalogue_item_id ? CRMCatalogueItem.find({ _id: doc.catalogue_item_id }).select("item_name item_code").lean() : [],
      CRMDocument.find(readFilter(user, { contract_id: doc._id, record_status: { $ne: "Archived" } })).sort({ createdAt: -1 }).lean(),
    ]);
    return {
      ...contractView(doc, customers, items),
      documents: docs.map(({ alerts_sent, ...d }) => ({ ...d, days_to_expiry: daysToExpiry(d.valid_till), validity_status: validityStatus(d.valid_till) })),
    };
  }
  const key = kind === "customers" ? "customer_id" : "catalogue_item_id";
  const contracts = await CRMContract.find(readFilter(user, { [key]: doc._id, record_status: { $ne: "Archived" } }))
    .sort({ start_date: -1 }).select("contract_code work_order_no project_category start_date end_date contract_value_inr status customer_id catalogue_item_id").lean();
  return { ...withCounts(kind, [doc], contracts)[0], contracts };
};

const createIn = async (user, kind, profile, body = {}, reason) => {
  const k = kindOf(kind);
  const values = await clean(user, k, profile, body, { creating: true });
  const access = accessFrom(body);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const code = await nextCode(toObjectId(user.orgId), k.entity, k.prefix, k.pad);
      return await createRecord({
        Model: k.Model, entityType: k.entity, user, companyId: profile.company_id,
        data: { visibility: profile.visibility, ...values, ...access, [k.codeField]: code, seller_profile_id: profile._id },
        reason: reason || body.change_reason || "",
      });
    } catch (err) {
      if (err?.code !== 11000 || attempt === 2) throw err;
    }
  }
  return null;
};

const create = async (user, kind, profileId, body = {}) => {
  const profile = await profileService.loadProfile(user, profileId);
  assertCanEdit(user, profile, "Seller profile");
  const doc = await createIn(user, kind, profile, body);
  return getOne(user, kind, doc._id);
};

const update = async (user, kind, id, body = {}) => {
  const k = kindOf(kind);
  const doc = await load(user, kind, id);
  const profile = await profileService.loadProfile(user, doc.seller_profile_id);
  const values = await clean(user, k, profile, body, { current: doc.toObject() });
  const { changed } = await updateRecord({
    doc, entityType: k.entity, user, body: { ...values, ...accessFrom(body) },
    allowedFields: [...Object.keys(k.rules), "name_key", "duration_months"], reason: body.change_reason, label: k.label,
  });
  return { record: await getOne(user, kind, id), changed };
};

const archive = async (user, kind, id, { archived = true, change_reason } = {}) => {
  const k = kindOf(kind);
  const doc = await load(user, kind, id);
  if (archived !== false && kind === "customers") {
    const n = await CRMContract.countDocuments({ customer_id: doc._id, record_status: { $ne: "Archived" } });
    if (n) throw new AppError(`This customer has ${n} contract(s). Archive those first.`, 409);
  }
  await setArchived({ doc, entityType: k.entity, user, archived: archived !== false, reason: change_reason, label: k.label });
  return getOne(user, kind, id);
};

const history = async (user, kind, id, limit) => {
  const k = kindOf(kind);
  const doc = await load(user, kind, id);
  return getHistory({ user, entityType: k.entity, doc, limit });
};

// ── Experience snapshot (section 4 of the Company Information form) ─
const experience = async (user, profileDoc, now = new Date()) => {
  const contracts = await activeContracts(user, profileDoc._id);
  const byCategory = {};
  for (const c of contracts) byCategory[c.project_category] = (byCategory[c.project_category] || 0) + 1;
  const firstYear = contracts.reduce((m, c) => {
    const y = c.year || (c.start_date ? new Date(c.start_date).getUTCFullYear() : null);
    return y && (m === null || y < m) ? y : m;
  }, null);
  const sum = (arr, f) => Math.round(arr.reduce((s, c) => s + (c[f] || 0), 0) * 100) / 100;
  const completed = contracts.filter((c) => c.status === "Completed");

  // Largest contracts started in the last 7 years — tenders ask for "one work of ₹X in the last 7 years".
  const since = new Date(now.getTime() - 7 * 365.25 * DAY);
  const largest = contracts
    .filter((c) => c.start_date && new Date(c.start_date) >= since && c.contract_value_inr)
    .sort((a, b) => b.contract_value_inr - a.contract_value_inr)
    .slice(0, 5)
    .map((c) => ({ _id: c._id, contract_code: c.contract_code, work_order_no: c.work_order_no, contract_value_inr: c.contract_value_inr, status: c.status, start_date: c.start_date }));

  return {
    total_contracts: contracts.length,
    completed_contracts: completed.length,
    running_contracts: contracts.filter((c) => c.status === "Running").length,
    contracts_by_category: byCategory,
    years_of_experience: firstYear ? new Date(now).getUTCFullYear() - firstYear : 0,
    first_contract_year: firstYear,
    contracts_12_months_plus: contracts.filter((c) => (c.duration_months || 0) >= 12).length,
    total_contract_value_inr: sum(contracts, "contract_value_inr"),
    completed_contract_value_inr: sum(completed, "contract_value_inr"),
    largest_last_7_years: largest,
  };
};

// ── Work order / completion certificate read by AI ──────────
// body: {
//   customer: { customer_id } | { customer_name, customer_type, state, ... }   (found by name, else created)
//   contract_id: "<existing>"            — update that contract (e.g. completion certificate)
//   contract: { work_order_no, project_category, start_date, ... }
//   document: { ai_doc_type, file, reference_no, issue_date, ... }
// }
// Everything is checked before anything is saved.
const applyWorkOrder = async (user, profileId, body = {}) => {
  const documents = require("../documents/document.service");
  const profile = await profileService.loadProfile(user, profileId);
  assertCanEdit(user, profile, "Seller profile");

  // Customer: chosen, matched by name, or new
  const cIn = body.customer && typeof body.customer === "object" ? body.customer : {};
  let customer = null;
  let newCustomer = null;
  if (cIn.customer_id) {
    customer = await CRMCustomer.findOne({ _id: toObjectId(cIn.customer_id), seller_profile_id: profile._id });
    if (!customer) throw fieldError({ customer_id: "Choose a customer of this profile" }, KINDS.customers.labels);
  } else if (cIn.customer_name) {
    customer = await CRMCustomer.findOne({ seller_profile_id: profile._id, name_key: nameKey(cIn.customer_name) });
    if (!customer) newCustomer = await clean(user, KINDS.customers, profile, cIn, { creating: true });
  } else if (!body.contract_id) {
    throw fieldError({ customer_name: "Enter the customer (client) name" }, KINDS.customers.labels);
  }

  // Contract: existing (update) or new
  let existing = null;
  if (body.contract_id) {
    existing = await CRMContract.findOne({ _id: toObjectId(body.contract_id), seller_profile_id: profile._id });
    if (!existing) throw fieldError({ contract_id: "Choose a contract of this profile" }, {});
    assertCanEdit(user, existing, "Contract");
  }
  const cBody = { ...(body.contract || {}) };
  delete cBody.customer_id;
  const k = KINDS.contracts;
  const contractValues = existing
    ? await clean(user, k, profile, cBody, { current: existing.toObject() })
    : await clean(user, k, profile, customer ? { ...cBody, customer_id: customer._id } : cBody, {
      creating: true, skipRequired: customer ? [] : ["customer_id"],
    });

  const docInput = Object.fromEntries(Object.entries(body.document || {}).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  docInput.checklist_key = docInput.checklist_key || "work_orders";
  const docValues = await documents.cleanDocInput(user, {
    category: "Experience",
    document: docInput.ai_doc_type === "completion_certificate" ? "Completion certificate" : "Work order",
    ...docInput,
  }, { creating: true });

  // Save: customer → contract → document
  if (newCustomer) customer = await createIn(user, "customers", profile, cIn, "Added from a work order");
  let contract;
  let contractChanged = false;
  if (existing) {
    ({ changed: contractChanged } = await updateRecord({
      doc: existing, entityType: k.entity, user, body: contractValues,
      allowedFields: [...Object.keys(k.rules), "duration_months"], reason: "From a completion certificate", label: k.label,
    }));
    contract = existing;
  } else {
    contract = await createIn(user, "contracts", profile, { ...cBody, customer_id: customer._id }, "Added from a work order");
  }
  const document = await documents.createLinkedDocument(user, profile, docValues, contract._id,
    `Read with AI — ${contract.contract_code}`);

  return {
    customer: { _id: customer?._id || contract.customer_id, customer_code: customer?.customer_code, customer_name: customer?.customer_name, created: Boolean(newCustomer) },
    contract: await getOne(user, "contracts", contract._id),
    contract_created: !existing,
    contract_changed: existing ? contractChanged : true,
    document,
  };
};

module.exports = { KINDS, monthsBetween, list, getOne, create, update, archive, history, experience, applyWorkOrder, withCounts };