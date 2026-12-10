// modules/subscription/planChange.service.js
// Customer requests a plan change -> Super Admin approves (applied at once) or rejects.

const mongoose          = require("mongoose");
const AppError          = require("../../utils/appError");
const PlanChangeRequest = require("./models/planChangeRequest.model");
const Subscription      = require("./models/subscription.Models");
const AuditLog          = require("../superAdmin/models/auditLog.models");
const Organization      = require("../organisation/models/organization.model");
const { loadPlan, getDirection, assertPlanFits, applyPlanToOrg } = require("../../utils/planChange");

// ─── Org Admin: create a request ─────────────────────────────
exports.createRequest = async (user, { planId, billingCycle, reason }) => {
  if (!user.orgId) throw new AppError("Organisation not found for this user", 400);
  if (!planId) throw new AppError("Plan ID is required", 400);
  if (billingCycle && !["monthly", "annual"].includes(billingCycle)) {
    throw new AppError('Billing cycle must be "monthly" or "annual"', 400);
  }

  const newPlan = await loadPlan(planId);
  if (!newPlan.is_public) throw new AppError("This plan is not available for subscription", 400);

  const subscription = await Subscription.findOne({ org_id: user.orgId, is_active: true }).lean();
  if (!subscription) throw new AppError("No active subscription found", 404);

  if (subscription.plan_id && String(subscription.plan_id) === String(newPlan._id)) {
    throw new AppError(`You are already on the ${newPlan.name} plan`, 400);
  }

  const pending = await PlanChangeRequest.findOne({ org_id: user.orgId, status: "Pending" }).lean();
  if (pending) {
    throw new AppError(
      `You already have a pending request to change to ${pending.requested_plan_name}. Please wait for it to be reviewed.`,
      409
    );
  }

  const currentPlan = subscription.plan_id ? await loadPlan(subscription.plan_id).catch(() => null) : null;
  const direction   = getDirection(currentPlan, newPlan);

  // Block early with a clear message if the org does not fit the new plan
  await assertPlanFits(user.orgId, newPlan);

  const request = await PlanChangeRequest.create({
    org_id:              user.orgId,
    current_plan_id:     subscription.plan_id || null,
    current_plan_name:   subscription.plan_snapshot?.name || currentPlan?.name || "",
    requested_plan_id:   newPlan._id,
    requested_plan_name: newPlan.name,
    direction,
    billing_cycle:       billingCycle || subscription.billing_cycle || "monthly",
    reason:              (reason || "").toString().slice(0, 500),
    status:              "Pending",
    requested_by:        user.userId || null,
    requested_by_email:  user.email || "",
  });

  return request;
};

// ─── Org Admin: own requests ─────────────────────────────────
exports.getMyRequests = async (user) => {
  if (!user.orgId) return [];
  return PlanChangeRequest.find({ org_id: user.orgId }).sort({ requested_at: -1 }).limit(20).lean();
};

// ─── Org Admin: cancel own pending request ───────────────────
exports.cancelMyRequest = async (user, id) => {
  const request = await PlanChangeRequest.findOne({ _id: id, org_id: user.orgId });
  if (!request) throw new AppError("Request not found", 404);
  if (request.status !== "Pending") throw new AppError("Only a pending request can be cancelled", 400);
  request.status = "Cancelled";
  await request.save();
  return request;
};

// ─── Super Admin: list ───────────────────────────────────────
exports.getAllRequests = async ({ status }) => {
  const filter = {};
  if (["Pending", "Approved", "Rejected", "Cancelled"].includes(status)) filter.status = status;
  return PlanChangeRequest.find(filter)
    .populate("org_id", "name slug contact_email")
    .populate("requested_by", "name email")
    .sort({ requested_at: -1 })
    .lean();
};

// ─── Super Admin: approve (applies the plan immediately) ─────
exports.approveRequest = async (id, reviewer, { note } = {}, ipAddress) => {
  const request = await PlanChangeRequest.findById(id);
  if (!request) throw new AppError("Plan change request not found", 404);
  if (request.status !== "Pending") throw new AppError("This request has already been reviewed", 400);

  const plan = await loadPlan(request.requested_plan_id);

  // Check again at approval time — the org may have grown since the request
  await assertPlanFits(request.org_id, plan);

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await applyPlanToOrg({ orgId: request.org_id, plan, actor: reviewer?.email || null, session });
      request.status            = "Approved";
      request.reviewed_by_email = reviewer?.email || "";
      request.reviewed_at       = new Date();
      request.review_note       = (note || "").toString().slice(0, 500);
      await request.save({ session });
    });
  } finally {
    await session.endSession();
  }

  const org = await Organization.findById(request.org_id).select("customer_id").lean();
  await AuditLog.create({
    actorEmail:     reviewer?.email || "SUPER_ADMIN",
    action:         "PLAN_OVERRIDE", // same action as Super Admin override; details.source tells them apart
    module:         "superAdmin",
    targetTenantId: org?.customer_id || null,
    details: {
      from:      request.current_plan_name,
      to:        request.requested_plan_name,
      direction: request.direction,
      source:    "plan_change_request",
      note:      request.review_note,
    },
    ipAddress,
  }).catch((e) => console.error("[planChange] audit log failed:", e.message));

  return request;
};

// ─── Super Admin: reject ─────────────────────────────────────
exports.rejectRequest = async (id, reviewer, { note } = {}) => {
  const request = await PlanChangeRequest.findById(id);
  if (!request) throw new AppError("Plan change request not found", 404);
  if (request.status !== "Pending") throw new AppError("This request has already been reviewed", 400);
  request.status            = "Rejected";
  request.reviewed_by_email = reviewer?.email || "";
  request.reviewed_at       = new Date();
  request.review_note       = (note || "").toString().slice(0, 500);
  await request.save();
  return request;
};