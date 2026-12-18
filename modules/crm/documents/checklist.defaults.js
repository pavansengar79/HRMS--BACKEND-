// modules/crm/documents/checklist.defaults.js
//
// Standard tender documents (from the Doc_Library sheet of the requirement
// workbook). Every seller profile is checked against this list so missing
// documents show up. An organisation can replace the list with its own
// (CRMDocChecklist); these are the defaults.

const item = (key, category, document, is_mandatory = true) => ({ key, category, document, is_mandatory });

const DEFAULT_CHECKLIST = [
  item("gst_registration",     "Statutory / Registration", "GST registration certificate"),
  item("pan_company",          "Statutory / Registration", "PAN – company"),
  item("pan_aadhaar_directors", "Identity / KYC",          "PAN & Aadhaar – directors"),
  item("incorporation",        "Statutory / Registration", "Certificate of incorporation"),
  item("office_premises",      "Statutory / Registration", "Office premises proof (deed / rent agreement)"),
  item("msme_udyam",           "Statutory / Registration", "MSME / Udyam registration"),
  item("audited_financials",   "Financial",                "Audited balance sheet & P&L (last 3 FY)"),
  item("itr",                  "Financial",                "Income tax returns (last 3 FY)"),
  item("ca_turnover",          "Financial",                "CA certificate – turnover"),
  item("ca_net_worth",         "Financial",                "CA certificate – net worth"),
  item("bank_solvency",        "Financial",                "Bank solvency certificate"),
  item("epf",                  "Statutory / Registration", "EPF registration"),
  item("esic",                 "Statutory / Registration", "ESIC registration"),
  item("labour_licence",       "Statutory / Registration", "Labour licence (Contract Labour Act)"),
  item("shops_establishment",  "Statutory / Registration", "Shops & establishment registration"),
  item("iso_9001",             "Certification",            "ISO 9001:2015"),
  item("iso_27001",            "Certification",            "ISO/IEC 27001"),
  item("cmmi",                 "Certification",            "CMMI level certificate"),
  item("nsic",                 "Statutory / Registration", "NSIC registration"),
  item("non_blacklisting",     "Tender Forms / Annexures", "Non-blacklisting affidavit (template)"),
  item("poa_board_resolution", "Tender Forms / Annexures", "Power of attorney / board resolution"),
  item("work_orders",          "Experience",               "Work orders & completion certificates"),
  item("company_profile",      "Experience",               "Company profile"),
];

// AI document type (ai/docTypes.js) → checklist item it fulfils.
const AI_TYPE_TO_CHECKLIST = {
  gst_certificate: "gst_registration",
  pan_card: "pan_company",
  incorporation_certificate: "incorporation",
  udyam_certificate: "msme_udyam",
  epf_registration: "epf",
  esic_registration: "esic",
  labour_licence: "labour_licence",
  shops_establishment: "shops_establishment",
  ca_turnover_certificate: "ca_turnover",
  net_worth_certificate: "ca_net_worth",
  bank_solvency_certificate: "bank_solvency",
  work_order: "work_orders",
  completion_certificate: "work_orders",
};

// ISO certificates fulfil the item of their standard.
const checklistKeyFor = (aiType, values = {}) => {
  if (aiType === "iso_certificate") {
    const std = String(values.iso_standard || "");
    if (/27001/.test(std)) return "iso_27001";
    if (/9001/.test(std)) return "iso_9001";
    return null;
  }
  return AI_TYPE_TO_CHECKLIST[aiType] || null;
};

module.exports = { DEFAULT_CHECKLIST, AI_TYPE_TO_CHECKLIST, checklistKeyFor };