// modules/crm/common/recordService.js
//
// Shared create / update / archive / access-change logic for every CRM
// entity, so each entity service only declares which fields it accepts.
// Every change writes a CRMAuditLog entry with the old and new values.

const AppError = require("../../../utils/appError");
const CRMAuditLog = require("./crmAudit.model");
const { assertCanEdit, canManageAccess, toObjectId } = require("./access");
const { VISIBILITY, EDIT_ACCESS } = require("./crmConstants");

const ACCESS_FIELDS = ["responsible_owner", "collaborators", "observers", "visibility", "edit_access"];

const plain = (v) => {
  if (v === undefined) return null;
  if (v && typeof v.toHexString === "function") return v.toHexString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plain);
  return v;
};
const same = (a, b) => JSON.stringify(plain(a)) === JSON.stringify(plain(b));

const pick = (body = {}, fields = []) =>
  fields.reduce((out, f) => {
    if (Object.prototype.hasOwnProperty.call(body, f)) out[f] = body[f];
    return out;
  }, {});

const writeAudit = async ({ user, entityType, doc, action, changes = [], reason = "" }) => {
  try {
    await CRMAuditLog.create({
      org_id: doc.org_id,
      entity_type: entityType,
      record_id: doc._id,
      action,
      changes,
      change_reason: (reason || "").slice(0, 300),
      version_no: doc.version_no,
      changed_by: toObjectId(user?.userId),
      changed_by_email: user?.email || null,
    });
  } catch (err) {
    // Audit must never block the business action.
    console.error("[crm] audit log failed:", err.message);
  }
};

const cleanAccess = (input = {}) => {
  const out = {};
  if ("visibility" in input) {
    if (!VISIBILITY.includes(input.visibility)) throw new AppError(`Visibility must be one of: ${VISIBILITY.join(", ")}`, 400);
    out.visibility = input.visibility;
  }
  if ("edit_access" in input) {
    if (!EDIT_ACCESS.includes(input.edit_access)) throw new AppError(`Edit access must be one of: ${EDIT_ACCESS.join(", ")}`, 400);
    out.edit_access = input.edit_access;
  }
  if ("responsible_owner" in input) out.responsible_owner = input.responsible_owner ? toObjectId(input.responsible_owner) : null;
  for (const key of ["collaborators", "observers"]) {
    if (key in input) {
      if (!Array.isArray(input[key])) throw new AppError(`${key} must be a list of user ids`, 400);
      out[key] = [...new Set(input[key].map(String))].map(toObjectId).filter(Boolean);
    }
  }
  return out;
};

// Create a record. `data` holds the entity fields already validated by the caller.
const createRecord = async ({ Model, entityType, user, data, companyId = null, reason = "" }) => {
  const access = cleanAccess(pick(data, ACCESS_FIELDS));
  const doc = new Model({
    ...data,
    ...access,
    org_id: toObjectId(user.orgId),
    company_id: toObjectId(companyId || user.companyId),
    responsible_owner: access.responsible_owner || toObjectId(user.userId),
    created_by: toObjectId(user.userId),
    last_modified_by: toObjectId(user.userId),
    version_no: 1,
  });
  await doc.save();
  await writeAudit({ user, entityType, doc, action: "Create", reason });
  return doc;
};

// Update allowed fields of a loaded document. Access fields need canManageAccess.
const updateRecord = async ({ doc, entityType, user, body, allowedFields, reason = "", label = "Record" }) => {
  assertCanEdit(user, doc, label);

  const wanted = pick(body, allowedFields);
  const accessInput = pick(body, ACCESS_FIELDS);
  if (Object.keys(accessInput).length && !canManageAccess(user, doc)) {
    throw new AppError("Only the owner or an admin can change ownership and visibility", 403);
  }
  Object.assign(wanted, cleanAccess(accessInput));

  const changes = [];
  for (const [field, value] of Object.entries(wanted)) {
    if (!same(doc.get(field), value)) {
      changes.push({ field, old_value: plain(doc.get(field)), new_value: plain(value) });
      doc.set(field, value);
    }
  }
  if (!changes.length) return { doc, changed: false };

  doc.version_no = (doc.version_no || 1) + 1;
  doc.last_modified_by = toObjectId(user.userId);
  await doc.save();

  const onlyAccess = changes.every((c) => ACCESS_FIELDS.includes(c.field));
  await writeAudit({ user, entityType, doc, action: onlyAccess ? "AccessChange" : "Update", changes, reason });
  return { doc, changed: true };
};

// Records are archived, never deleted.
const setArchived = async ({ doc, entityType, user, archived, reason = "", label = "Record" }) => {
  assertCanEdit(user, doc, label);
  const next = archived ? "Archived" : "Active";
  if (doc.record_status === next) return doc;
  const old = doc.record_status;
  doc.record_status = next;
  doc.version_no = (doc.version_no || 1) + 1;
  doc.last_modified_by = toObjectId(user.userId);
  await doc.save();
  await writeAudit({
    user, entityType, doc,
    action: archived ? "Archive" : "Restore",
    changes: [{ field: "record_status", old_value: old, new_value: next }],
    reason,
  });
  return doc;
};

const getHistory = async ({ user, entityType, doc, limit = 50 }) =>
  CRMAuditLog.find({ org_id: toObjectId(user.orgId), entity_type: entityType, record_id: doc._id })
    .sort({ changed_on: -1 })
    .limit(Math.min(Number(limit) || 50, 200))
    .lean();

module.exports = { pick, createRecord, updateRecord, setArchived, getHistory, writeAudit, ACCESS_FIELDS };