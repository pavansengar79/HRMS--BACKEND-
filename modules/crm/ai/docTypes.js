// modules/crm/ai/docTypes.js
//
// Documents the AI reader knows. For each: the Doc Library category, the
// fields to read, their type, and where the value is used later
// (`target`, e.g. "profile.gstin"). Phase 1/2 screens use `target` to put
// confirmed values into the seller profile, contracts and so on.
//
// Field types: text | date | amount | int | id:<check> | enum:<RefList name>

// Read from every document (Doc Library columns).
const COMMON_FIELDS = [
  { key: "document_title",    label: "Document title",    type: "text" },
  { key: "reference_no",      label: "Reference / certificate no.", type: "text", target: "document.reference_no" },
  { key: "issue_date",        label: "Issue date",        type: "date", target: "document.issue_date" },
  { key: "valid_till",        label: "Valid till",        type: "date", target: "document.valid_till" },
  { key: "issued_to",         label: "Issued to (name on document)", type: "text" },
  { key: "issuing_authority", label: "Issuing authority", type: "text" },
];

const DOC_TYPES = {
  gst_certificate: {
    label: "GST registration certificate", category: "Statutory / Registration",
    hint: "GST REG-06 certificate",
    fields: [
      { key: "gstin", label: "GSTIN", type: "id:gstin", target: "profile.gstin" },
      { key: "legal_name", label: "Legal name", type: "text", target: "profile.legal_name" },
      { key: "trade_name", label: "Trade name", type: "text" },
      { key: "constitution", label: "Constitution of business", type: "enum:Constitution", target: "profile.constitution" },
      { key: "registered_address", label: "Principal place of business", type: "text", target: "profile.registered_address" },
      { key: "registration_date", label: "Date of liability / registration", type: "date" },
    ],
  },
  pan_card: {
    label: "PAN card", category: "Identity / KYC",
    hint: "Income Tax Department PAN card or PAN allotment letter",
    fields: [
      { key: "pan", label: "PAN", type: "id:pan", target: "profile.pan" },
      { key: "name_on_pan", label: "Name", type: "text" },
      { key: "date_of_incorporation", label: "Date of incorporation / birth", type: "date" },
    ],
  },
  incorporation_certificate: {
    label: "Certificate of incorporation", category: "Statutory / Registration",
    hint: "MCA certificate of incorporation (company or LLP)",
    fields: [
      { key: "cin", label: "CIN / LLPIN", type: "id:cin", target: "profile.cin" },
      { key: "legal_name", label: "Company name", type: "text", target: "profile.legal_name" },
      { key: "date_of_incorporation", label: "Date of incorporation", type: "date", target: "profile.date_of_incorporation" },
      { key: "constitution", label: "Company type", type: "enum:Constitution", target: "profile.constitution" },
      { key: "pan", label: "PAN (if printed)", type: "id:pan", target: "profile.pan" },
    ],
  },
  udyam_certificate: {
    label: "Udyam / MSME registration", category: "Statutory / Registration",
    hint: "Udyam registration certificate",
    fields: [
      { key: "udyam_no", label: "Udyam registration no.", type: "id:udyam", target: "profile.udyam_no" },
      { key: "msme_category", label: "Enterprise type", type: "enum:MSME_Category", target: "profile.msme_category" },
      { key: "legal_name", label: "Name of enterprise", type: "text" },
      { key: "date_of_incorporation", label: "Date of incorporation", type: "date" },
    ],
  },
  epf_registration: {
    label: "EPF registration", category: "Statutory / Registration",
    hint: "EPFO establishment code allotment",
    fields: [{ key: "epf_code", label: "EPF establishment code", type: "text", target: "profile.epf_code" }],
  },
  esic_registration: {
    label: "ESIC registration", category: "Statutory / Registration",
    hint: "ESIC registration / code allotment (C-11)",
    fields: [{ key: "esic_code", label: "ESIC registration code", type: "text", target: "profile.esic_code" }],
  },
  labour_licence: {
    label: "Labour licence (Contract Labour Act)", category: "Statutory / Registration",
    hint: "Licence under the Contract Labour (Regulation & Abolition) Act",
    fields: [
      { key: "labour_licence_no", label: "Licence no.", type: "text", target: "profile.labour_licence_no" },
      { key: "max_workers", label: "Maximum workers allowed", type: "int" },
    ],
  },
  shops_establishment: {
    label: "Shops & establishment registration", category: "Statutory / Registration",
    hint: "Shops and establishment / trade licence",
    fields: [{ key: "shops_licence_no", label: "Registration / licence no.", type: "text", target: "profile.shops_licence_no" }],
  },
  iso_certificate: {
    label: "ISO certificate", category: "Certification",
    hint: "ISO 9001 / 27001 / 45001 / 14001 certificate",
    fields: [
      { key: "iso_standard", label: "Standard", type: "enum:ISO_Standard", target: "profile.iso_certifications" },
      { key: "certification_body", label: "Certification body", type: "text" },
      { key: "scope", label: "Scope of certification", type: "text" },
    ],
  },
  ca_turnover_certificate: {
    label: "CA certificate – turnover", category: "Financial",
    hint: "Chartered accountant certificate of annual turnover",
    fields: [
      { key: "turnover_by_year", label: "Turnover by financial year", type: "turnover_list", target: "turnover" },
      { key: "ca_name", label: "CA / firm name", type: "text" },
      { key: "udin", label: "UDIN", type: "text" },
    ],
  },
  net_worth_certificate: {
    label: "CA certificate – net worth", category: "Financial",
    hint: "Chartered accountant certificate of net worth",
    fields: [
      { key: "net_worth_inr", label: "Net worth (INR)", type: "amount", target: "profile.net_worth_inr" },
      { key: "as_on_date", label: "As on date", type: "date" },
      { key: "udin", label: "UDIN", type: "text" },
    ],
  },
  bank_solvency_certificate: {
    label: "Bank solvency certificate", category: "Financial",
    hint: "Bank solvency certificate",
    fields: [
      { key: "solvency_amount_inr", label: "Solvency amount (INR)", type: "amount", target: "profile.solvency_certificate_value_inr" },
      { key: "bank_name", label: "Bank name", type: "text" },
    ],
  },
  bank_details: {
    label: "Bank details (cancelled cheque / bank letter)", category: "Financial",
    hint: "Cancelled cheque or bank account confirmation letter",
    fields: [
      { key: "bank_name", label: "Bank name", type: "text", target: "profile.bank_name" },
      { key: "bank_account_no", label: "Account number", type: "text", target: "profile.bank_account_no" },
      { key: "bank_ifsc", label: "IFSC", type: "id:ifsc", target: "profile.bank_ifsc" },
      { key: "account_holder", label: "Account holder name", type: "text" },
    ],
  },
  work_order: {
    label: "Work order / LOA / contract", category: "Experience",
    hint: "Work order, letter of award, GeM contract or agreement",
    fields: [
      { key: "work_order_no", label: "Work order / contract no.", type: "text", target: "contract.work_order_no" },
      { key: "client_name", label: "Client / buyer", type: "text", target: "contract.customer" },
      { key: "project_category", label: "Category", type: "enum:Project_Category", target: "contract.project_category" },
      { key: "work_specifications", label: "Scope of work", type: "text", target: "contract.work_specifications" },
      { key: "location", label: "Location", type: "text", target: "contract.location" },
      { key: "contract_value_inr", label: "Contract value (INR)", type: "amount", target: "contract.contract_value_inr" },
      { key: "start_date", label: "Start date", type: "date", target: "contract.start_date" },
      { key: "end_date", label: "End date", type: "date", target: "contract.end_date" },
      { key: "delivery_scope_persons", label: "Manpower / team size", type: "int", target: "contract.delivery_scope_persons" },
    ],
  },
  completion_certificate: {
    label: "Completion / performance certificate", category: "Experience",
    hint: "Work completion or satisfactory performance certificate",
    fields: [
      { key: "work_order_no", label: "Work order / contract no.", type: "text", target: "contract.work_order_no" },
      { key: "client_name", label: "Client", type: "text" },
      { key: "delivered_value_inr", label: "Value of work done (INR)", type: "amount", target: "contract.delivered_value_inr" },
      { key: "completion_date", label: "Completion date", type: "date", target: "contract.end_date" },
    ],
  },
  other: {
    label: "Other document", category: "Other",
    hint: "Any other document",
    fields: [],
  },
};

const list = () =>
  Object.entries(DOC_TYPES).map(([key, t]) => ({
    key, label: t.label, category: t.category,
    fields: [...t.fields, ...COMMON_FIELDS].map(({ key: k, label, type, target }) => ({ key: k, label, type, target: target || null })),
  }));

module.exports = { DOC_TYPES, COMMON_FIELDS, list };