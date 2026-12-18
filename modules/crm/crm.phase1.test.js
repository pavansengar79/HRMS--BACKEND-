// modules/crm/crm.phase1.test.js
// Unit tests for CRM Phase 1 helpers (no database, no network).

const test = require("node:test");
const assert = require("node:assert/strict");

const expiry = require("./documents/expiry");
const { cleanFields } = require("./common/fieldRules");
const { readiness } = require("./documents/document.service");
const { summary, cleanTurnover, cleanContacts } = require("./profile/profile.service");
const { DEFAULT_CHECKLIST, checklistKeyFor } = require("./documents/checklist.defaults");
const { crmDocExpiryTemplate } = require("../../utils/email/templates/crmDocExpiry");

// 10:00 IST on 18 Dec 2026
const NOW = new Date("2026-12-18T04:30:00.000Z");
const d = (iso) => new Date(`${iso}T00:00:00.000Z`);

test("days to expiry use the Indian date", () => {
  assert.equal(expiry.daysToExpiry(d("2026-12-18"), NOW), 0);
  assert.equal(expiry.daysToExpiry(d("2026-12-28"), NOW), 10);
  assert.equal(expiry.daysToExpiry(d("2026-12-17"), NOW), -1);
  // 23:30 IST on 18 Dec is still 18 Dec in India (18:00 UTC)
  assert.equal(expiry.daysToExpiry(d("2026-12-18"), new Date("2026-12-18T18:00:00.000Z")), 0);
  // 00:30 IST on 19 Dec (19:00 UTC on 18 Dec) is already the next day
  assert.equal(expiry.daysToExpiry(d("2026-12-18"), new Date("2026-12-18T19:00:00.000Z")), -1);
  assert.equal(expiry.daysToExpiry(null, NOW), null);
});

test("validity status follows the workbook", () => {
  assert.equal(expiry.validityStatus(null, NOW), "No expiry set");
  assert.equal(expiry.validityStatus(d("2026-12-17"), NOW), "Expired");
  assert.equal(expiry.validityStatus(d("2026-12-18"), NOW), "Expiring ≤30 days");
  assert.equal(expiry.validityStatus(d("2027-01-17"), NOW), "Expiring ≤30 days");
  assert.equal(expiry.validityStatus(d("2027-01-18"), NOW), "Valid");
});

test("only the nearest reminder is due, once", () => {
  assert.equal(expiry.dueAlert(d("2027-01-17"), [], NOW), 30);   // 30 days
  assert.equal(expiry.dueAlert(d("2027-01-18"), [], NOW), null); // 31 days
  assert.equal(expiry.dueAlert(d("2026-12-23"), [], NOW), 7);    // 5 days → only the 7-day one
  assert.equal(expiry.dueAlert(d("2026-12-23"), [30, 15, 7], NOW), null);
  assert.equal(expiry.dueAlert(d("2026-12-18"), [30, 15, 7], NOW), 0);
  assert.equal(expiry.dueAlert(d("2026-12-17"), [], NOW), null); // already expired
  assert.deepEqual(expiry.markSent(7, []), [30, 15, 7]);
  assert.deepEqual(expiry.markSent(0, [30]), [30, 15, 7, 0]);
});

test("field rules clean and check values", () => {
  const rules = { gstin: "id:gstin", net: "amount", inc: "date", c: "enum:Constitution", iso: "enumlist:ISO_Standard", name: "text:5", web: "url" };
  const lists = { Constitution: ["LLP"], ISO_Standard: ["ISO 9001", "ISO 27001"] };
  const ok = cleanFields({ gstin: "27aapfu0939f1zv", net: "1.5 crore", inc: "31/03/2020", c: "LLP", iso: "ISO 9001; ISO 27001; ISO 9001", web: "www.a.in" }, rules, lists);
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.values.gstin, "27AAPFU0939F1ZV");
  assert.equal(ok.values.net, 15000000);
  assert.equal(ok.values.inc.toISOString(), "2020-03-31T00:00:00.000Z");
  assert.deepEqual(ok.values.iso, ["ISO 9001", "ISO 27001"]);

  const bad = cleanFields({ gstin: "27AAPFU0939F1ZA", net: "-5", c: "Company", iso: ["ISO 1"], name: "too long", web: "x" }, rules, lists);
  assert.deepEqual(Object.keys(bad.errors).sort(), ["c", "gstin", "iso", "name", "net", "web"]);

  const cleared = cleanFields({ gstin: "", net: null, iso: [] }, rules, lists);
  assert.deepEqual(cleared.values, { gstin: "", net: null, iso: [] });
  assert.deepEqual(cleanFields({}, rules, lists).values, {}); // fields not sent stay untouched
});

test("turnover: year format, duplicates, newest first", () => {
  const rows = cleanTurnover([{ financial_year: "2022-23", turnover_inr: "50 lakh" }, { financial_year: "2023-24", turnover_inr: 100 }]);
  assert.deepEqual(rows.map((r) => r.financial_year), ["2023-24", "2022-23"]);
  assert.equal(rows[1].turnover_inr, 5000000);
  assert.throws(() => cleanTurnover([{ financial_year: "2023-25", turnover_inr: 1 }]), /2024-25/);
  assert.throws(() => cleanTurnover([{ financial_year: "1999-00", turnover_inr: 1 }, { financial_year: "1999-00", turnover_inr: 2 }]), /twice/);
  assert.equal(cleanTurnover([{ financial_year: "1999-00", turnover_inr: 1 }])[0].financial_year, "1999-00");
});

test("contacts need a known role and a name", () => {
  const ok = cleanContacts([{ contact_role: "Authorised Signatory", person_name: " Ravi ", email: "R@X.IN" }]);
  assert.equal(ok[0].person_name, "Ravi");
  assert.equal(ok[0].email, "r@x.in");
  try {
    cleanContacts([{ contact_role: "Boss", person_name: "", phone: "abc" }]);
    assert.fail("should throw");
  } catch (err) {
    assert.deepEqual(Object.keys(err.fieldErrors).sort(), ["contacts.0.contact_role", "contacts.0.person_name", "contacts.0.phone"]);
  }
});

test("profile summary: average of the last 3 years and completion", () => {
  const s = summary({
    legal_name: "A", gstin: "X",
    turnover: [
      { financial_year: "2021-22", turnover_inr: 999 },
      { financial_year: "2024-25", turnover_inr: 300 },
      { financial_year: "2023-24", turnover_inr: 200 },
      { financial_year: "2022-23", turnover_inr: 100 },
    ],
    contacts: [{ contact_role: "Authorised Signatory" }],
  });
  assert.equal(s.average_turnover_last3, 200);
  assert.deepEqual(s.turnover_years_counted, ["2024-25", "2023-24", "2022-23"]);
  assert.deepEqual(s.missing_contact_roles, ["Tender Coordinator", "Technical Contact", "Accounts Contact"]);
  assert.equal(s.completion_percent, Math.round((2 + 3 + 1) / (24 + 3 + 4) * 100));
  assert.equal(summary({}).average_turnover_last3, null);
});

test("checklist status picks the best document per item", () => {
  const items = DEFAULT_CHECKLIST.slice(0, 3);
  const docs = [
    { _id: "a", checklist_key: "gst_registration", validity_status: "Expired", valid_till: d("2026-01-01"), record_status: "Active" },
    { _id: "b", checklist_key: "gst_registration", validity_status: "Valid", valid_till: d("2028-01-01"), record_status: "Active" },
    { _id: "c", checklist_key: "pan_company", validity_status: "Expired", valid_till: d("2026-01-01"), record_status: "Active" },
    { _id: "d", checklist_key: "pan_aadhaar_directors", validity_status: "Valid", record_status: "Archived" },
  ];
  const r = readiness(items, docs);
  assert.deepEqual(r.checklist.map((c) => [c.key, c.status, c.document_id]), [
    ["gst_registration", "Available", "b"],
    ["pan_company", "Expired", "c"],
    ["pan_aadhaar_directors", "Missing", null],
  ]);
  assert.equal(r.counts.documents_on_file, 3);
  assert.equal(r.counts.mandatory_missing, 1);
});

test("AI document types map to checklist items", () => {
  assert.equal(DEFAULT_CHECKLIST.length, 23);
  assert.equal(new Set(DEFAULT_CHECKLIST.map((i) => i.key)).size, 23);
  assert.equal(checklistKeyFor("gst_certificate"), "gst_registration");
  assert.equal(checklistKeyFor("iso_certificate", { iso_standard: "ISO 27001" }), "iso_27001");
  assert.equal(checklistKeyFor("iso_certificate", { iso_standard: "ISO 14001" }), null);
  assert.equal(checklistKeyFor("other"), null);
});

test("expiry email lists documents and escapes names", () => {
  const { subject, html } = crmDocExpiryTemplate({
    name: "Ravi <b>",
    docs: [{ doc_code: "D-0001", document: "EPF <registration>", legal_name: "Alpha", valid_till: d("2026-12-25"), days: 7 }],
  });
  assert.match(subject, /A document is about to expire/);
  assert.match(html, /Expires in 7 days/);
  assert.match(html, /EPF &lt;registration&gt;/);
  assert.ok(!html.includes("<b>"), "user text is escaped");
  assert.match(html, /25 Dec 2026/);
});