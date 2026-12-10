// modules/subscription/models/planChangeRequest.model.js
// A customer's request to move to another plan. Super Admin approves or rejects.

const mongoose = require("mongoose");

const planChangeRequestSchema = new mongoose.Schema(
  {
    org_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Organization",
      required: [true, "org_id is required"],
      index: true,
    },
    current_plan_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Plan",
      default: null,
    },
    current_plan_name: { type: String, default: "" },
    requested_plan_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Plan",
      required: [true, "requested_plan_id is required"],
    },
    requested_plan_name: { type: String, default: "" },
    direction: {
      type: String,
      enum: ["upgrade", "downgrade", "same"],
      required: true,
    },
    billing_cycle: {
      type: String,
      enum: ["monthly", "annual"],
      default: "monthly",
    },
    reason: {
      type: String,
      default: "",
      maxlength: [500, "Reason cannot exceed 500 characters"],
    },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Rejected", "Cancelled"],
      default: "Pending",
      index: true,
    },
    requested_by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    requested_by_email: { type: String, default: "" },
    requested_at: { type: Date, default: Date.now },
    reviewed_by_email: { type: String, default: "" },
    reviewed_at: { type: Date, default: null },
    review_note: { type: String, default: "", maxlength: 500 },
  },
  { timestamps: true }
);

planChangeRequestSchema.index({ org_id: 1, status: 1 });
planChangeRequestSchema.index({ status: 1, requested_at: -1 });

module.exports = mongoose.model("PlanChangeRequest", planChangeRequestSchema);