// modules/crm/crm.permissions.js
//
// CRM module permissions. Format: crm.<resource>.<action>.
// Added to the database by scripts/seedCRM.js (safe to run many times).
// Later phases append their permissions here.

const perm = (resource, action, label, description) => ({
  name: `crm.${resource}.${action}`,
  slug: `crm.${resource}.${action}`,
  module: "crm",
  action,
  label,
  scope: ["org", "company", "unit"],
  description,
  category: "CRM",
  frRef: null,
});

const CRM_PERMISSIONS = [
  perm("files",   "create", "Upload CRM Files",     "Upload documents and files in the CRM module"),
  perm("ai",      "use",    "Use AI Auto-fill",       "Read uploaded documents with AI to fill fields"),
  perm("reflist", "update", "Manage CRM Dropdowns", "Add or remove organisation dropdown values in the CRM module"),

  // Phase 1 — seller profile and Doc Library
  perm("profile",   "read",   "View Seller Profile",   "View the seller company profile, turnover and contacts"),
  perm("profile",   "create", "Create Seller Profile", "Create the seller profile of a company"),
  perm("profile",   "update", "Edit Seller Profile",   "Change the seller profile, turnover and contacts"),
  perm("documents", "read",   "View Doc Library",      "View documents, checklist and expiry alerts"),
  perm("documents", "create", "Add Documents",         "Add documents to the Doc Library"),
  perm("documents", "update", "Edit Documents",        "Change or archive documents in the Doc Library"),
];

// System roles that receive every CRM permission.
const CRM_ROLES = ["org_admin", "company_admin"];

module.exports = { CRM_PERMISSIONS, CRM_ROLES };