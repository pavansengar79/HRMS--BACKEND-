// modules/crm/crm.plans.js
//
// Default plans that include the CRM module. Created by scripts/seedCRM.js
// only when a plan with the same name does not exist yet — existing plans
// (Professionals, Teams, Enterprise, custom ones) are never changed.
// Super Admin can edit these or create more from Plans & Billing.
//
// Prices follow the existing plan seeder: price_annual is the per-month
// price when billed annually. Change them in Super Admin before going live.

const CRM_PLANS = [
  {
    name:            "CRM Starter",
    package_type:    "teams",
    structure_level: "company",
    price_monthly:   999,
    price_annual:    799,
    seat_limit:      10,
    moduleSlugs:     ["crm", "organisation", "auth"],
    features:        ["ai_autofill"],
    status:          "Active",
    is_custom:       false,
    is_public:       true,
    version:         1,
  },
  {
    name:            "HRMS + CRM",
    package_type:    "enterprise",
    structure_level: "enterprise",
    price_monthly:   2499,
    price_annual:    1999,
    seat_limit:      200,
    moduleSlugs:     ["employee", "attendance", "leave", "payroll", "organisation", "auth", "crm"],
    features: [
      "shift", "roster", "shift_roster", "bulk_import_export", "leave_encashment", "sandwich_rule",
      "leave_liability_report", "custom_roles", "horizontal_delegation", "payslip_pdf_download",
      "advanced_reports", "bu_site_structure", "ai_autofill",
    ],
    status:          "Active",
    is_custom:       false,
    is_public:       true,
    version:         1,
  },
];

module.exports = { CRM_PLANS };