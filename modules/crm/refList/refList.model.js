// modules/crm/refList/refList.model.js
//
// Extra dropdown values an organisation adds on top of the defaults
// in refList.defaults.js.

const mongoose = require("mongoose");

const crmRefListSchema = new mongoose.Schema(
  {
    org_id:     { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    list_name:  { type: String, required: true, trim: true },
    item_value: { type: String, required: true, trim: true, maxlength: 150 },
    sort_order: { type: Number, default: 0 },
    is_active:  { type: Boolean, default: true },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

crmRefListSchema.index({ org_id: 1, list_name: 1, item_value: 1 }, { unique: true });

module.exports = mongoose.models.CRMRefList || mongoose.model("CRMRefList", crmRefListSchema);