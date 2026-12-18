// jobs/crmDocExpiry.job.js
//
// CRM — daily email to document owners: documents that expire in 30, 15
// or 7 days, or today. One email per person per day, listing all their
// documents. Each reminder is sent once (Doc.alerts_sent); changing the
// Valid till date starts the reminders again.
//
// Runs only for organisations whose plan has the CRM module switched on.
// Does not touch any HRMS data.

const { CRMDocument } = require("../modules/crm/documents/document.model");
const { CRMSellerProfile } = require("../modules/crm/profile/profile.model");
const { dueAlert, markSent, daysToExpiry, todayIST } = require("../modules/crm/documents/expiry");
const OrgModule = require("../modules/orgModule/models/orgModule.model");
const Module = require("../modules/module/models/module.model");
const Subscription = require("../modules/subscription/models/subscription.Models");
const User = require("../modules/auth/models/user.model");
const { crmDocExpiryTemplate } = require("../utils/email/templates/crmDocExpiry");

const DAY = 24 * 60 * 60 * 1000;

// Replaceable in tests.
const mailer = { send: (args) => require("../utils/email/email").sendEmail(args) };

const crmOrgIds = async () => {
  const mod = await Module.findOne({ slug: "crm", is_active: true }).select("_id").lean();
  if (!mod) return [];
  const orgIds = await OrgModule.distinct("org_id", { module_id: mod._id, is_active: true });
  if (!orgIds.length) return [];
  const subs = await Subscription.find({ org_id: { $in: orgIds }, is_active: true, status: { $nin: ["Expired", "Cancelled"] } })
    .select("org_id status ends_at").lean();
  const now = new Date();
  return subs
    .filter((s) => !(s.status === "Trial" && s.ends_at && now > new Date(s.ends_at)))
    .map((s) => s.org_id);
};

const runCrmDocExpiry = async ({ now = new Date() } = {}) => {
  const orgIds = await crmOrgIds();
  const result = { organisations: orgIds.length, documents_due: 0, emails_sent: 0, emails_failed: 0, no_recipient: 0 };
  if (!orgIds.length) return result;

  const today = todayIST(now);
  const docs = await CRMDocument.find({
    org_id: { $in: orgIds },
    record_status: "Active",
    valid_till: { $gte: new Date(today), $lte: new Date(today + 31 * DAY) },
  }).select("org_id seller_profile_id doc_code document valid_till alerts_sent responsible_owner created_by").lean();

  const due = docs
    .map((d) => ({ ...d, bucket: dueAlert(d.valid_till, d.alerts_sent || [], now), days: daysToExpiry(d.valid_till, now) }))
    .filter((d) => d.bucket !== null);
  result.documents_due = due.length;
  if (!due.length) return result;

  const profiles = await CRMSellerProfile.find({ _id: { $in: due.map((d) => d.seller_profile_id) } }).select("legal_name").lean();
  const ownerIds = [...new Set(due.map((d) => String(d.responsible_owner || d.created_by || "")).filter(Boolean))];
  const users = await User.find({ _id: { $in: ownerIds }, is_deleted: { $ne: true }, status: "ACTIVE" }).select("name email").lean();

  // Group by owner.
  const byOwner = new Map();
  for (const d of due) {
    const ownerId = String(d.responsible_owner || d.created_by || "");
    const u = users.find((x) => String(x._id) === ownerId);
    if (!u?.email) { result.no_recipient += 1; continue; }
    if (!byOwner.has(ownerId)) byOwner.set(ownerId, { user: u, docs: [] });
    byOwner.get(ownerId).docs.push({
      ...d,
      legal_name: profiles.find((p) => String(p._id) === String(d.seller_profile_id))?.legal_name || "",
    });
  }

  for (const { user, docs: list } of byOwner.values()) {
    list.sort((a, b) => a.days - b.days);
    const { subject, html } = crmDocExpiryTemplate({ name: user.name, docs: list });
    try {
      await mailer.send({ to: user.email, subject, html });
      result.emails_sent += 1;
      await CRMDocument.bulkWrite(list.map((d) => ({
        updateOne: { filter: { _id: d._id }, update: { $set: { alerts_sent: markSent(d.bucket, d.alerts_sent || []) } } },
      })));
    } catch (err) {
      // Not marked as sent, so it is tried again tomorrow.
      result.emails_failed += 1;
      console.error(`[crm-expiry] email to user ${user._id} failed: ${err.message}`);
    }
  }
  return result;
};

module.exports = { runCrmDocExpiry, mailer };