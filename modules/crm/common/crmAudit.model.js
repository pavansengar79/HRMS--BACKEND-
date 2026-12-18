// modules/crm/common/crmAudit.model.js
//
// Field-level history of every CRM record: who changed what, the old
// and new value, the reason and the version. Separate from the HRMS
// audit log so the two never affect each other.

const mongoose = require("mongoose");

const { ObjectId } = mongoose.Schema.Types;

const changeSchema = new mongoose.Schema(
  {
    field:     { type: String, required: true },
    old_value: { type: mongoose.Schema.Types.Mixed, default: null },
    new_value: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { _id: false }
);

const crmAuditSchema = new mongoose.Schema(
  {
    org_id:        { type: ObjectId, ref: "Organization", required: true },
    entity_type:   { type: String, required: true },   // e.g. "seller_profile", "document"
    record_id:     { type: ObjectId, required: true },
    action:        { type: String, enum: ["Create", "Update", "Archive", "Restore", "AccessChange"], required: true },
    changes:       { type: [changeSchema], default: [] },
    change_reason: { type: String, trim: true, maxlength: 300, default: "" },
    version_no:    { type: Number, default: 1 },
    changed_by:    { type: ObjectId, ref: "User", default: null },
    changed_by_email: { type: String, default: null },
  },
  { timestamps: { createdAt: "changed_on", updatedAt: false } }
);

crmAuditSchema.index({ org_id: 1, entity_type: 1, record_id: 1, changed_on: -1 });

module.exports = mongoose.models.CRMAuditLog || mongoose.model("CRMAuditLog", crmAuditSchema);