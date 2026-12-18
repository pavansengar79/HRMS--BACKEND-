// middlewares/requireModule.middleware.js
//
// requireModule("crm") — lets the request through only when the
// organisation of the logged-in user has an active subscription
// (trial not expired) and the module is switched on for it (OrgModule).
//
// Super Admin is always allowed. Use it after authenticate:
//   router.use(authenticate, requireModule("crm"))

const Subscription = require("../modules/subscription/models/subscription.Models");
const OrgModule    = require("../modules/orgModule/models/orgModule.model");
const Module       = require("../modules/module/models/module.model");

const deny = (res, status, code, message, extra = {}) =>
  res.status(status).json({ success: false, code, message, ...extra });

const requireModule = (slug) => async (req, res, next) => {
  try {
    if (req.user?.role === "SUPER_ADMIN") return next();

    const orgId = req.user?.orgId;
    if (!orgId) {
      return deny(res, 403, "ORG_REQUIRED", "This feature is available only inside an organisation.");
    }

    const subscription = await Subscription.findOne({ org_id: orgId, is_active: true })
      .select("status ends_at")
      .lean();
    if (!subscription) {
      return deny(res, 403, "SUBSCRIPTION_NOT_FOUND", "No active subscription found. Please contact support.");
    }
    if (["Expired", "Cancelled"].includes(subscription.status)) {
      return deny(res, 403, "SUBSCRIPTION_INACTIVE", "Your subscription has ended. Please renew to continue.", { upgradeUrl: "/pricing" });
    }
    if (subscription.status === "Trial" && subscription.ends_at && new Date() > new Date(subscription.ends_at)) {
      return deny(res, 403, "TRIAL_EXPIRED", "Your trial has expired. Please upgrade your plan.", { upgradeUrl: "/pricing" });
    }

    const moduleDoc = await Module.findOne({ slug, is_active: true }).select("_id name").lean();
    if (!moduleDoc) {
      return deny(res, 403, "MODULE_NOT_FOUND", `Module "${slug}" does not exist on this platform.`);
    }

    const orgModule = await OrgModule.findOne({ org_id: orgId, module_id: moduleDoc._id, is_active: true })
      .select("_id")
      .lean();
    if (!orgModule) {
      return deny(res, 403, "MODULE_NOT_AVAILABLE",
        `The ${moduleDoc.name} module is not part of your plan.`, { upgradeUrl: "/pricing" });
    }

    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = { requireModule };