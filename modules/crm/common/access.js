// modules/crm/common/access.js
//
// Who can see and change a CRM record.
//
// Visibility
//   Private       → owner, collaborators, observers and the creator
//   Team          → everyone in the same company (+ the people above)
//   Organisation  → everyone in the organisation
// Edit access
//   Owner only             → owner
//   Owner & Collaborators  → owner + collaborators
//   All users              → anyone who can see the record
// Org Admin sees and edits every record of the organisation;
// Company Admin every record of their company.

const mongoose = require("mongoose");
const AppError = require("../../../utils/appError");
const { ORG_ADMIN_ROLES, COMPANY_ADMIN_ROLES } = require("./crmConstants");

const idStr = (v) => (v && v._id ? v._id : v)?.toString?.() || null;
const toObjectId = (v) => (v && mongoose.isValidObjectId(v) ? new mongoose.Types.ObjectId(String(v)) : null);

const isSuperAdmin  = (user) => user?.role === "SUPER_ADMIN";
const isOrgAdmin    = (user) => isSuperAdmin(user) || ORG_ADMIN_ROLES.includes(user?.role);
const isCompanyAdmin = (user) => COMPANY_ADMIN_ROLES.includes(user?.role);

// Mongo filter: records of the user's organisation that the user may see.
// `extra` is merged in (e.g. { record_status: { $ne: "Archived" } }).
const readFilter = (user, extra = {}) => {
  if (!user?.orgId) throw new AppError("Organisation context is required", 403);
  const base = { org_id: toObjectId(user.orgId), ...extra };

  if (isOrgAdmin(user)) return base;

  const userId    = toObjectId(user.userId);
  const companyId = toObjectId(user.companyId);

  if (isCompanyAdmin(user) && companyId) {
    return { ...base, $or: [{ company_id: companyId }, { visibility: "Organisation" }] };
  }

  const or = [
    { visibility: "Organisation" },
    { responsible_owner: userId },
    { collaborators: userId },
    { observers: userId },
    { created_by: userId },
  ];
  // Team = same company. A user without a company sees Team records like Organisation ones.
  or.push(companyId ? { visibility: "Team", company_id: companyId } : { visibility: "Team" });

  return { ...base, $or: or };
};

const sameOrg = (user, doc) => isSuperAdmin(user) || idStr(doc?.org_id) === String(user?.orgId);

const canRead = (user, doc) => {
  if (!doc || !sameOrg(user, doc)) return false;
  if (isOrgAdmin(user)) return true;
  const uid = String(user.userId);
  if (isCompanyAdmin(user) && user.companyId && idStr(doc.company_id) === String(user.companyId)) return true;
  if (doc.visibility === "Organisation") return true;
  if (doc.visibility === "Team" && (!user.companyId || idStr(doc.company_id) === String(user.companyId))) return true;
  return [doc.responsible_owner, doc.created_by].some((v) => idStr(v) === uid)
    || (doc.collaborators || []).some((v) => idStr(v) === uid)
    || (doc.observers || []).some((v) => idStr(v) === uid);
};

const canEdit = (user, doc) => {
  if (!canRead(user, doc)) return false;
  if (isOrgAdmin(user)) return true;
  if (isCompanyAdmin(user) && user.companyId && idStr(doc.company_id) === String(user.companyId)) return true;

  const uid = String(user.userId);
  const isOwner = idStr(doc.responsible_owner) === uid
    || (!doc.responsible_owner && idStr(doc.created_by) === uid);
  const isCollaborator = (doc.collaborators || []).some((v) => idStr(v) === uid);

  switch (doc.edit_access) {
    case "Owner only":  return isOwner;
    case "All users":   return true;
    default:            return isOwner || isCollaborator; // "Owner & Collaborators"
  }
};

// Only admins and the owner may change owner, collaborators, observers, visibility and edit access.
const canManageAccess = (user, doc) => {
  if (!canRead(user, doc)) return false;
  if (isOrgAdmin(user)) return true;
  if (isCompanyAdmin(user) && user.companyId && idStr(doc.company_id) === String(user.companyId)) return true;
  const uid = String(user.userId);
  return idStr(doc.responsible_owner) === uid || (!doc.responsible_owner && idStr(doc.created_by) === uid);
};

const assertCanRead = (user, doc, label = "Record") => {
  // 404 for records outside the user's reach, so their existence is not revealed.
  if (!canRead(user, doc)) throw new AppError(`${label} not found`, 404);
};

const assertCanEdit = (user, doc, label = "Record") => {
  assertCanRead(user, doc, label);
  if (!canEdit(user, doc)) throw new AppError(`You do not have permission to change this ${label.toLowerCase()}`, 403);
};

module.exports = {
  readFilter, canRead, canEdit, canManageAccess,
  assertCanRead, assertCanEdit,
  isOrgAdmin, isCompanyAdmin, toObjectId,
};