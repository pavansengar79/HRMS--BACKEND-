// modules/crm/profile/profile.model.js
//
// Seller Company Profile — one per existing HRMS company (1 : 1).
// The HRMS company itself is never changed; its details are only copied
// in once, when the profile is created.
// Turnover and contacts are small lists, so they live inside the profile.

const mongoose = require("mongoose");
const crmRecordPlugin = require("../common/crmRecord.plugin");

const CONTACT_ROLES = ["Authorised Signatory", "Tender Coordinator", "Technical Contact", "Accounts Contact"];
const PROFILE_STATUS = ["Draft", "Active", "Suspended"];

const turnoverSchema = new mongoose.Schema(
  {
    financial_year: { type: String, required: true, match: [/^\d{4}-\d{2}$/, "Financial year must look like 2024-25"] },
    turnover_inr:   { type: Number, required: true, min: [0, "Turnover cannot be negative"] },
    source_doc_id:  { type: mongoose.Schema.Types.ObjectId, ref: "CRMDocument", default: null },
  },
  { _id: false }
);

const contactSchema = new mongoose.Schema(
  {
    contact_role: { type: String, enum: CONTACT_ROLES, required: true },
    person_name:  { type: String, trim: true, required: true, maxlength: 150 },
    designation:  { type: String, trim: true, default: "", maxlength: 100 },
    phone:        { type: String, trim: true, default: "", maxlength: 20 },
    email:        { type: String, trim: true, lowercase: true, default: "", maxlength: 150 },
  },
  { _id: true }
);

const profileSchema = new mongoose.Schema(
  {
    profile_code:   { type: String, required: true },          // SP-001
    profile_status: { type: String, enum: PROFILE_STATUS, default: "Draft" },

    // 1. Corporate identity
    legal_name:            { type: String, trim: true, required: [true, "Legal name is required"], maxlength: 200 },
    constitution:          { type: String, trim: true, default: "" },
    date_of_incorporation: { type: Date, default: null },
    cin:                   { type: String, trim: true, uppercase: true, default: "" },
    registered_address:    { type: String, trim: true, default: "" },
    branch_address:        { type: String, trim: true, default: "" },
    website:               { type: String, trim: true, default: "" },
    official_email:        { type: String, trim: true, lowercase: true, default: "" },
    nature_of_business:    { type: String, trim: true, default: "" },
    udyam_no:              { type: String, trim: true, uppercase: true, default: "" },
    msme_category:         { type: String, trim: true, default: "" },
    startup_recognition:   { type: String, trim: true, default: "" },

    // 2. Statutory & tax
    pan:               { type: String, trim: true, uppercase: true, default: "" },
    gstin:             { type: String, trim: true, uppercase: true, default: "" },
    epf_code:          { type: String, trim: true, default: "" },
    esic_code:         { type: String, trim: true, default: "" },
    labour_licence_no: { type: String, trim: true, default: "" },
    shops_licence_no:  { type: String, trim: true, default: "" },
    iso_certifications: [{ type: String, trim: true }],
    gem_seller_id:     { type: String, trim: true, default: "" },

    // 3. Financial capability
    net_worth_inr:                  { type: Number, min: 0, default: null },
    solvency_certificate_value_inr: { type: Number, min: 0, default: null },
    emd_mode:        { type: String, trim: true, default: "" },
    bank_name:       { type: String, trim: true, default: "" },
    bank_account_no: { type: String, trim: true, default: "" },
    bank_ifsc:       { type: String, trim: true, uppercase: true, default: "" },
    turnover:        { type: [turnoverSchema], default: [] },

    // 6. Signatory & contacts
    contacts: { type: [contactSchema], default: [] },
  },
  { timestamps: true, collection: "crm_seller_profiles" }
);

profileSchema.plugin(crmRecordPlugin);

// One profile per company; codes unique inside the organisation.
profileSchema.index({ org_id: 1, company_id: 1 }, { unique: true });
profileSchema.index({ org_id: 1, profile_code: 1 }, { unique: true });

const CRMSellerProfile = mongoose.models.CRMSellerProfile || mongoose.model("CRMSellerProfile", profileSchema);

module.exports = { CRMSellerProfile, CONTACT_ROLES, PROFILE_STATUS };