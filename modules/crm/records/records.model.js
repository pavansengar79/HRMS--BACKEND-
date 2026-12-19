// modules/crm/records/records.model.js
//
// Phase 2 — what the seller offers and has delivered:
//   Catalogue item (IT-001)  products & services offered
//   Customer       (CU-001)  clients who awarded work
//   Contract       (CT-001)  work orders: customer, value, dates, status
// All belong to one seller profile. Counts (contracts per customer,
// value executed per item, experience) are worked out when read.

const mongoose = require("mongoose");
const crmRecordPlugin = require("../common/crmRecord.plugin");

const { ObjectId } = mongoose.Schema.Types;
const profileRef = { type: ObjectId, ref: "CRMSellerProfile", required: true, index: true };

// "Directorate of Tourism,  Govt. of Bihar" → "directorate of tourism govt of bihar"
const nameKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, " ").trim();

// ── Catalogue item ──────────────────────────────────────────
const catalogueSchema = new mongoose.Schema(
  {
    item_code: { type: String, required: true },
    seller_profile_id: profileRef,
    item_type: { type: String, required: true },
    category: { type: String, required: true },
    sub_category: { type: String, trim: true, default: "" },
    item_name: { type: String, trim: true, required: true, maxlength: 200 },
    name_key: { type: String, required: true },
    description: { type: String, trim: true, default: "" },
    sac_hsn_code: { type: String, trim: true, default: "" },
    unit_of_measure: { type: String, trim: true, default: "" },
    base_rate_inr: { type: Number, min: 0, default: null },
    gst_rate: { type: String, trim: true, default: "" },
    tender_keywords: [{ type: String, trim: true }],
  },
  { timestamps: true, collection: "crm_catalogue_items" }
);
catalogueSchema.plugin(crmRecordPlugin);
catalogueSchema.index({ org_id: 1, item_code: 1 }, { unique: true });
catalogueSchema.index({ seller_profile_id: 1, name_key: 1 });

// ── Customer ────────────────────────────────────────────────
const customerSchema = new mongoose.Schema(
  {
    customer_code: { type: String, required: true },
    seller_profile_id: profileRef,
    customer_name: { type: String, trim: true, required: true, maxlength: 200 },
    name_key: { type: String, required: true },
    customer_type: { type: String, trim: true, default: "" },
    sector: { type: String, trim: true, default: "" },
    industry: { type: String, trim: true, default: "" },
    state: { type: String, trim: true, default: "" },
    contact_person: { type: String, trim: true, default: "" },
    contact_phone: { type: String, trim: true, default: "" },
    contact_email: { type: String, trim: true, lowercase: true, default: "" },
    gstin: { type: String, trim: true, uppercase: true, default: "" },
    address: { type: String, trim: true, default: "" },
  },
  { timestamps: true, collection: "crm_customers" }
);
customerSchema.plugin(crmRecordPlugin);
customerSchema.index({ org_id: 1, customer_code: 1 }, { unique: true });
customerSchema.index({ seller_profile_id: 1, name_key: 1 });

// ── Contract ────────────────────────────────────────────────
const contractSchema = new mongoose.Schema(
  {
    contract_code: { type: String, required: true },
    seller_profile_id: profileRef,
    customer_id: { type: ObjectId, ref: "CRMCustomer", required: true, index: true },
    catalogue_item_id: { type: ObjectId, ref: "CRMCatalogueItem", default: null, index: true },
    year: { type: Number, default: null },
    project_category: { type: String, required: true },
    location: { type: String, trim: true, default: "" },
    work_order_no: { type: String, trim: true, default: "" },
    work_specifications: { type: String, trim: true, default: "" },
    delivery_scope_persons: { type: Number, min: 0, default: null },
    start_date: { type: Date, required: true },
    end_date: { type: Date, default: null },
    duration_months: { type: Number, default: null },
    contract_value_inr: { type: Number, min: 0, default: null },
    delivered_value_inr: { type: Number, min: 0, default: null },
    status: { type: String, required: true },
  },
  { timestamps: true, collection: "crm_contracts" }
);
contractSchema.plugin(crmRecordPlugin);
contractSchema.index({ org_id: 1, contract_code: 1 }, { unique: true });
contractSchema.index({ seller_profile_id: 1, start_date: -1 });

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

module.exports = {
  CRMCatalogueItem: model("CRMCatalogueItem", catalogueSchema),
  CRMCustomer: model("CRMCustomer", customerSchema),
  CRMContract: model("CRMContract", contractSchema),
  nameKey,
};