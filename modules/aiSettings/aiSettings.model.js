// modules/aiSettings/aiSettings.model.js
//
// AI settings of one organisation ("bring your own key").
// The API key is stored encrypted and is never sent back to the browser —
// only its last 4 characters are shown.

const mongoose = require("mongoose");

const { ObjectId } = mongoose.Schema.Types;

const orgAiSettingSchema = new mongoose.Schema(
  {
    org_id:   { type: ObjectId, ref: "Organization", required: true, unique: true },
    enabled:  { type: Boolean, default: false },
    provider: { type: String, enum: ["gemini", "openai"], default: "gemini" },
    model:    { type: String, trim: true, default: "" }, // empty → provider default

    api_key_enc: { type: String, default: null, select: false },
    key_last4:   { type: String, default: null },
    key_updated_at: { type: Date, default: null },
    key_updated_by: { type: ObjectId, ref: "User", default: null },

    // Customer accepts that uploaded documents are sent to the AI provider.
    consent_accepted: { type: Boolean, default: false },
    consent_by:       { type: ObjectId, ref: "User", default: null },
    consent_at:       { type: Date, default: null },

    monthly_limit: { type: Number, default: 500, min: 0 }, // documents per month
    usage_month:   { type: String, default: null },        // "YYYY-MM"
    usage_count:   { type: Number, default: 0 },

    last_test_ok: { type: Boolean, default: null },
    last_test_at: { type: Date, default: null },
    updated_by:   { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.models.OrgAiSetting || mongoose.model("OrgAiSetting", orgAiSettingSchema);