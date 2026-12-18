// modules/crm/common/counter.model.js
//
// Running numbers for readable CRM codes, per organisation:
//   nextCode(orgId, "seller_profile", "SP", 3) → "SP-001", "SP-002" …
//   nextCode(orgId, "document", "D", 4)        → "D-0001" …

const mongoose = require("mongoose");

const counterSchema = new mongoose.Schema(
  {
    org_id: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    key:    { type: String, required: true },
    seq:    { type: Number, default: 0 },
  },
  { versionKey: false }
);
counterSchema.index({ org_id: 1, key: 1 }, { unique: true });

const CRMCounter = mongoose.models.CRMCounter || mongoose.model("CRMCounter", counterSchema);

const nextCode = async (orgId, key, prefix, pad) => {
  const doc = await CRMCounter.findOneAndUpdate(
    { org_id: orgId, key },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  return `${prefix}-${String(doc.seq).padStart(pad, "0")}`;
};

module.exports = { CRMCounter, nextCode };
