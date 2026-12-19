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

  // Phase 2 — catalogue, customers, contracts
  perm("catalogue", "read",   "View Catalogue",        "View products and services offered"),
  perm("catalogue", "create", "Add Catalogue Items",   "Add products and services to the catalogue"),
  perm("catalogue", "update", "Edit Catalogue",        "Change or archive catalogue items"),
  perm("customers", "read",   "View Customers",        "View customers (clients)"),
  perm("customers", "create", "Add Customers",         "Add customers"),
  perm("customers", "update", "Edit Customers",        "Change or archive customers"),
  perm("contracts", "read",   "View Contracts",        "View contracts / work orders and the experience summary"),
  perm("contracts", "create", "Add Contracts",         "Add contracts, also from a work order read with AI"),
  perm("contracts", "update", "Edit Contracts",        "Change or archive contracts"),
];

// System roles that receive every CRM permission.
const CRM_ROLES = ["org_admin", "company_admin"];

module.exports = { CRM_PERMISSIONS, CRM_ROLES };