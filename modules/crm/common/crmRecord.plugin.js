// modules/crm/common/crmRecord.plugin.js
//
// Common fields for every CRM module record (seller profile, document,
// catalogue item, customer, contract, inventory …).
//
//   schema.plugin(crmRecordPlugin)
//
// Adds: org_id, company_id, ownership (owner / collaborators / observers),
// visibility, edit access, record status, version and created/modified by.
// createdAt / updatedAt come from { timestamps: true } on the schema.

const mongoose = require("mongoose");
const { VISIBILITY, EDIT_ACCESS, RECORD_STATUS } = require("./crmConstants");

const { ObjectId } = mongoose.Schema.Types;

module.exports = function crmRecordPlugin(schema) {
  schema.add({
    org_id:     { type: ObjectId, ref: "Organization", required: [true, "org_id is required"], index: true },
    company_id: { type: ObjectId, ref: "Company", default: null, index: true },

    responsible_owner: { type: ObjectId, ref: "User", default: null },
    collaborators:     [{ type: ObjectId, ref: "User" }],
    observers:         [{ type: ObjectId, ref: "User" }],

    visibility:    { type: String, enum: VISIBILITY, default: "Team" },
    edit_access:   { type: String, enum: EDIT_ACCESS, default: "Owner & Collaborators" },
    record_status: { type: String, enum: RECORD_STATUS, default: "Active", index: true },

    version_no:       { type: Number, default: 1 },
    created_by:       { type: ObjectId, ref: "User", default: null },
    last_modified_by: { type: ObjectId, ref: "User", default: null },
    remarks:          { type: String, trim: true, default: "" },
  });

  schema.index({ org_id: 1, record_status: 1 });
};