// modules/crm/refList/refList.defaults.js
//
// Default dropdown values for the CRM module (from the "Lists" sheet of
// the requirement workbook). Every organisation gets these; an Org Admin
// can add extra values for their organisation (stored in CRMRefList).

module.exports = {
  Constitution: ["Private Limited", "Public Limited", "LLP", "Partnership", "Proprietorship", "OPC", "Society / Trust"],
  Visibility: ["Private", "Team", "Organisation"],
  Edit_Access: ["Owner only", "Owner & Collaborators", "All users"],
  Record_Status: ["Active", "Inactive", "Archived"],
  Yes_No: ["Yes", "No"],
  Customer_Type: ["Central Govt", "State Govt", "PSU", "Defence", "Autonomous Body", "Local Body", "Private"],
  State_UT: [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
    "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
    "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman & Nicobar Islands", "Chandigarh",
    "Dadra & Nagar Haveli and Daman & Diu", "Delhi", "Jammu & Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
  ],
  Project_Category: ["Manpower", "Software", "Social Media", "Facility Management", "Consultancy", "Other"],
  Contract_Status: ["Upcoming", "Running", "Completed", "Terminated", "On Hold"],
  Doc_Category: [
    "Statutory / Registration", "Identity / KYC", "Financial", "Certification", "Tender Forms / Annexures",
    "Experience", "Technical", "Compliance", "Other",
  ],
  Financial_Year: ["2020-21", "2021-22", "2022-23", "2023-24", "2024-25", "2025-26", "2026-27", "2027-28"],
  EMD_Mode: ["FDR", "Bank Guarantee", "Online / Net banking", "MSME exemption", "Startup exemption", "Not applicable"],
  MSME_Category: ["Micro", "Small", "Medium", "Not registered"],
  ISO_Standard: ["ISO 9001", "ISO 27001", "ISO 45001", "ISO 14001", "None"],
  Item_Type: ["Service", "Product", "Software / Licence", "Solution (Bundle)"],
  Unit_of_Measure: ["Per person / month", "Per month", "Per year", "Per project", "Per hour", "Per unit", "Lump sum"],
  GST_Rate: ["0%", "5%", "12%", "18%", "28%"],
  Stock_Unit: ["Nos", "Kg", "Litre", "Box", "Set", "Licence", "Hours", "Person-month", "Days", "Months", "Projects"],
  Delivery_Mode: ["On-site", "Remote", "Hybrid", "Not applicable"],
  Billing_Model: ["Per hour", "Per day", "Per person-month", "Monthly retainer", "Fixed project price", "Milestone-based", "Per unit"],
  Skill_Level: ["Unskilled", "Semi-skilled", "Skilled", "Highly skilled", "Supervisor", "Professional / Consultant"],
  Product_Category: [
    "Hardware / IT equipment", "Consumables", "Stationery", "Uniform & PPE", "Software licence", "Tools & equipment", "Other",
  ],
  Profile_Status: ["Draft", "Active", "Suspended"],
  // Client Segmentation List sheet (Phase 2)
  Client_Sector: [
    "BFSI", "IT&ITES", "Media & Telecom", "Retail, CPG & Hospitality", "Healthcare & Life Sciences",
    "Manufacturing & Automotive", "Travel, Transport & Logistics", "Energy, Resources & Utilities",
    "Real Estate & Construction", "Public Sector, Gov & Education", "Professional Services",
  ],
};