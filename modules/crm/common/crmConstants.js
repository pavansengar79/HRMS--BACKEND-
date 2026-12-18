// modules/crm/common/crmConstants.js
//
// Fixed values used by the CRM module. Dropdown values that customers
// may extend live in refList.defaults.js instead.

module.exports = {
  VISIBILITY:    ["Private", "Team", "Organisation"],
  EDIT_ACCESS:   ["Owner only", "Owner & Collaborators", "All users"],
  RECORD_STATUS: ["Active", "Inactive", "Archived"],

  // Fields every crm record carries; never set directly from a request body.
  SYSTEM_FIELDS: [
    "_id", "org_id", "company_id", "version_no", "created_by", "last_modified_by",
    "createdAt", "updatedAt", "__v",
  ],

  // Roles that see and edit every crm record of their scope.
  ORG_ADMIN_ROLES:     ["org_admin"],
  COMPANY_ADMIN_ROLES: ["company_admin"],

  MAX_UPLOAD_BYTES: 10 * 1024 * 1024, // 10 MB
};