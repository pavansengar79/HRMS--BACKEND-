// modules/crm/documents/document.model.js
//
// Doc Library — documents of a seller profile (GST, PAN, ISO, CA
// certificates, work orders …) with validity dates for expiry alerts.
// Days to expiry and validity status are worked out when read, never stored.

const mongoose = require("mongoose");
const crmRecordPlugin = require("../common/crmRecord.plugin");

const { ObjectId } = mongoose.Schema.Types;

const fileSchema = new mongoose.Schema(
  {
    url:           { type: String, required: true },
    public_id:     { type: String, default: null },
    resource_type: { type: String, default: null },
    bytes:         { type: Number, default: null },
    original_name: { type: String, default: null },
    mimetype:      { type: String, default: null },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    doc_code:          { type: String, required: true },            // D-0001
    seller_profile_id: { type: ObjectId, ref: "CRMSellerProfile", required: true, index: true },
    contract_id:       { type: ObjectId, default: null },            // Phase 2: contract this proves

    category:       { type: String, trim: true, required: [true, "Category is required"] },
    document:       { type: String, trim: true, required: [true, "Document name is required"], maxlength: 200 },
    checklist_key:  { type: String, default: null },                 // which checklist item it fulfils
    ai_doc_type:    { type: String, default: null },                 // set when read by AI
    reference_no:   { type: String, trim: true, default: "", maxlength: 100 },
    financial_year: { type: String, trim: true, default: "" },
    issue_date:     { type: Date, default: null },
    valid_till:     { type: Date, default: null, index: true },
    is_mandatory:   { type: Boolean, default: true },
    file:           { type: fileSchema, default: null },

    // Expiry reminders already emailed for the current valid_till (30/15/7/0).
    alerts_sent: { type: [Number], default: [] },
  },
  { timestamps: true, collection: "crm_documents" }
);

documentSchema.plugin(crmRecordPlugin);
documentSchema.index({ org_id: 1, doc_code: 1 }, { unique: true });

const CRMDocument = mongoose.models.CRMDocument || mongoose.model("CRMDocument", documentSchema);

// Organisation's own checklist (replaces the default list when present).
const checklistSchema = new mongoose.Schema(
  {
    org_id: { type: ObjectId, ref: "Organization", required: true, unique: true },
    items: [
      new mongoose.Schema(
        {
          key:          { type: String, required: true },
          category:     { type: String, required: true },
          document:     { type: String, required: true },
          is_mandatory: { type: Boolean, default: true },
        },
        { _id: false }
      ),
    ],
    updated_by: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true, collection: "crm_doc_checklists" }
);

const CRMDocChecklist = mongoose.models.CRMDocChecklist || mongoose.model("CRMDocChecklist", checklistSchema);

module.exports = { CRMDocument, CRMDocChecklist };