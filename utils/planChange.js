// utils/planChange.js
// One place for changing an organisation's plan.
// Used by: Super Admin "Override plan" and approval of a customer's
// plan change request. Never deletes data — it only switches modules
// on/off and updates the subscription's plan snapshot.

const AppError     = require("./appError");
const Plan         = require("../modules/plan/models/plan.model");
const Subscription = require("../modules/subscription/models/subscription.Models");
const OrgModule    = require("../modules/orgModule/models/orgModule.model");
const Organization = require("../modules/organisation/models/organization.model");
const Customer     = require("../modules/customer/models/customer.model");
const Employee     = require("../modules/employee/models/employee.model");
const Company      = require("../modules/company/models/company.model");
const User         = require("../modules/auth/models/user.model");
const Role         = require("../modules/role/role.model");

const LEVEL_RANK = { unit: 1, company: 2, enterprise: 3 };

// Load a plan with its modules (slug + id). Throws if not usable.
const loadPlan = async (planId) => {
  const plan = await Plan.findOne({ _id: planId, is_deleted: false })
    .populate("modules", "_id slug name");
  if (!plan) throw new AppError("Plan not found", 404);
  if (plan.status !== "Active") throw new AppError("This plan is not active", 400);
  return plan;
};

// Snapshot stored on the subscription. Modules are stored as SLUGS
// (the permission filter at login reads slugs).
const buildPlanSnapshot = (plan) => ({
  name:            plan.name,
  price_monthly:   plan.price_monthly,
  price_annual:    plan.price_annual,
  seat_limit:      plan.seat_limit,
  modules:         (plan.modules || []).map((m) => m.slug).filter(Boolean),
  features:        plan.features || [],
  structure_level: plan.structure_level,
  package_type:    plan.package_type,
});

// "upgrade" | "downgrade" | "same" — by structure level, then seats, then price.
const compareRank = (plan) => {
  const level = LEVEL_RANK[plan.structure_level] || 0;
  const seats = plan.seat_limit === null || plan.seat_limit === undefined ? Infinity : plan.seat_limit;
  const price = plan.price_monthly === null || plan.price_monthly === undefined ? Infinity : plan.price_monthly;
  return [level, seats, price];
};

const getDirection = (fromPlan, toPlan) => {
  if (!fromPlan) return "upgrade";
  const a = compareRank(fromPlan);
  const b = compareRank(toPlan);
  for (let i = 0; i < a.length; i++) {
    if (b[i] > a[i]) return "upgrade";
    if (b[i] < a[i]) return "downgrade";
  }
  return "same";
};

// Returns a list of plain-English reasons the org does not fit the plan.
// Empty list = the org fits.
const checkPlanLimits = async (orgId, plan) => {
  const problems = [];

  // 1) Seats — active (not terminated) employees
  if (plan.seat_limit !== null && plan.seat_limit !== undefined) {
    const employees = await Employee.countDocuments({
      org_id:    orgId,
      isDeleted: false,
      status:    { $nin: ["TERMINATED"] },
    });
    if (employees > plan.seat_limit) {
      problems.push(
        `You have ${employees} active employees; ${plan.name} allows ${plan.seat_limit}. Reduce employees before changing to this plan.`
      );
    }
  }

  // 2) Companies — only Enterprise allows more than one company
  if (plan.structure_level !== "enterprise") {
    const companies = await Company.countDocuments({ org_id: orgId, is_deleted: false });
    if (companies > 1) {
      problems.push(
        `You have ${companies} companies; ${plan.name} allows 1. Remove extra companies before changing to this plan.`
      );
    }
  }

  // 3) Company-level users need the "organisation" module
  const slugs = (plan.modules || []).map((m) => m.slug);
  if (!slugs.includes("organisation")) {
    const companyRoles = await Role.find({ level: "company" }).select("_id").lean();
    if (companyRoles.length) {
      const companyUsers = await User.countDocuments({
        org_id:     orgId,
        is_deleted: false,
        status:     "ACTIVE",
        roleId:     { $in: companyRoles.map((r) => r._id) },
      });
      if (companyUsers > 0) {
        problems.push(
          `You have ${companyUsers} company-level user(s) (for example Company Admin); ${plan.name} does not include company management. Change or deactivate them first.`
        );
      }
    }
  }

  return problems;
};

// Throws 400 with all reasons if the org does not fit the plan.
const assertPlanFits = async (orgId, plan) => {
  const problems = await checkPlanLimits(orgId, plan);
  if (problems.length) throw new AppError(problems.join(" "), 400);
};

// Apply the plan to the org: subscription snapshot + org modules + customer plan.
// Keeps subscription status and dates (trial stays trial).
const applyPlanToOrg = async ({ orgId, plan, actor = null, session = null }) => {
  const opts = session ? { session } : {};

  const subscription = await Subscription.findOne({ org_id: orgId, is_active: true }).session(session);
  if (!subscription) throw new AppError("No active subscription found for this organisation", 404);

  subscription.plan_id         = plan._id;
  subscription.plan_snapshot   = buildPlanSnapshot(plan);
  subscription.seats_purchased = plan.seat_limit;
  await subscription.save(opts);

  // Org modules: plan modules on, everything else off (records are kept).
  const now       = new Date();
  const moduleIds = (plan.modules || []).map((m) => m._id);

  for (const moduleId of moduleIds) {
    await OrgModule.updateOne(
      { org_id: orgId, module_id: moduleId },
      {
        $set:         { is_active: true, deactivated_at: null },
        $setOnInsert: { org_id: orgId, module_id: moduleId, activated_at: now, created_by: actor },
      },
      { upsert: true, ...opts }
    );
  }
  await OrgModule.updateMany(
    { org_id: orgId, module_id: { $nin: moduleIds }, is_active: true },
    { $set: { is_active: false, deactivated_at: now } },
    opts
  );

  // Keep the customer record's plan in step
  const org = await Organization.findById(orgId).select("customer_id").session(session).lean();
  if (org?.customer_id) {
    await Customer.updateOne({ _id: org.customer_id }, { $set: { plan_id: plan._id } }, opts);
  }

  return subscription;
};

module.exports = {
  loadPlan,
  buildPlanSnapshot,
  getDirection,
  checkPlanLimits,
  assertPlanFits,
  applyPlanToOrg,
};