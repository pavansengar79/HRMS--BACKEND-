// modules/crm/crm.phase0.test.js
// Unit tests for CRM Phase 0 helpers (no database, no network).

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { checks, toIsoDate, toAmount, gstinChecksumOk } = require("./ai/validators");
const { normaliseAnswer, cleanValue } = require("./ai/extract.service");
const access = require("./common/access");

const oid = () => new mongoose.Types.ObjectId().toString();

// ── Validators ───────────────────────────────────────────────
test("GSTIN: valid checksum passes, wrong check digit fails", () => {
  assert.equal(gstinChecksumOk("27AAPFU0939F1ZV"), true);
  assert.equal(checks.gstin("27aapfu0939f1zv").valid, true);
  assert.equal(checks.gstin("27AAPFU0939F1ZV").value, "27AAPFU0939F1ZV");
  const wrong = checks.gstin("27AAPFU0939F1ZA");
  assert.equal(wrong.valid, false);
  assert.match(wrong.message, /check digit/);
  assert.equal(checks.gstin("1234").valid, false);
});

test("PAN, IFSC, CIN, LLPIN, Udyam formats", () => {
  assert.equal(checks.pan("aapfu0939f").valid, true);
  assert.equal(checks.pan("AAPF0939F").valid, false);
  assert.equal(checks.ifsc("SBIN0001234").valid, true);
  assert.equal(checks.ifsc("SBIN1001234").valid, false);
  assert.equal(checks.cin("U72200UP2019PTC123456").valid, true);
  assert.equal(checks.cin("AAB-1234").valid, true);
  assert.equal(checks.cin("X1").valid, false);
  assert.equal(checks.udyam("udyam-up-29-0012345").valid, true);
  assert.equal(checks.udyam("UDYAM-UP-29-12345").valid, false);
});

test("dates are read in Indian order and normalised", () => {
  assert.equal(toIsoDate("31/12/2026"), "2026-12-31");
  assert.equal(toIsoDate("31-Dec-2026"), "2026-12-31");
  assert.equal(toIsoDate("5 September 2025"), "2025-09-05");
  assert.equal(toIsoDate("2026-02-30"), null);
  assert.equal(toIsoDate("next year"), null);
});

test("amounts understand commas, rupee sign, lakh and crore", () => {
  assert.equal(toAmount("₹ 1,23,45,678.50"), 12345678.5);
  assert.equal(toAmount("45 lakh"), 4500000);
  assert.equal(toAmount("1.2 crore"), 12000000);
  assert.equal(toAmount(5000), 5000);
  assert.equal(toAmount("abc"), null);
});

test("enum values are matched to the dropdown wording", () => {
  assert.deepEqual(cleanValue({ type: "enum:Constitution" }, "PRIVATE LIMITED COMPANY").value, "Private Limited");
  assert.equal(cleanValue({ type: "enum:Constitution" }, "Proprietor").value, "Proprietorship");
  assert.equal(cleanValue({ type: "enum:MSME_Category" }, "MICRO").value, "Micro");
  assert.equal(cleanValue({ type: "enum:MSME_Category" }, "Huge").valid, false);
});

// ── AI answer normalisation ─────────────────────────────────
test("GST certificate answer is cleaned, validated and cross-checked", () => {
  const out = normaliseAnswer({
    doc_type: "gst_certificate",
    confidence: 0.93,
    fields: {
      gstin: { value: "27aapfu0939f1zv", confidence: 0.98 },
      legal_name: { value: "  Beno Support Pvt Ltd ", confidence: 0.95 },
      constitution: { value: "Private Limited Company", confidence: 0.9 },
      registration_date: { value: "01/07/2017", confidence: 0.4 },
      valid_till: { value: "01/01/2020", confidence: 0.9 },
      made_up_field: { value: "ignored" },
    },
  });
  const f = Object.fromEntries(out.fields.map((x) => [x.key, x]));
  assert.equal(out.doc_type, "gst_certificate");
  assert.equal(out.category, "Statutory / Registration");
  assert.equal(f.gstin.value, "27AAPFU0939F1ZV");
  assert.equal(f.gstin.valid, true);
  assert.equal(f.gstin.target, "profile.gstin");
  assert.equal(f.legal_name.value, "Beno Support Pvt Ltd");
  assert.equal(f.constitution.value, "Private Limited");
  assert.equal(f.registration_date.value, "2017-07-01");
  assert.equal(f.registration_date.needs_review, true); // low confidence
  assert.equal(f.trade_name.value, null);
  assert.equal("made_up_field" in f, false);
  assert.ok(out.warnings.some((w) => /expired/.test(w.message)));
});

test("document type: known types kept, hint used, unknown becomes other", () => {
  const out = normaliseAnswer({ doc_type: "incorporation_certificate", fields: { pan: "AAAAA1111A" } });
  assert.equal(out.doc_type, "incorporation_certificate");
  assert.equal(out.fields.find((x) => x.key === "pan").valid, true);
  assert.equal(normaliseAnswer({ doc_type: "gst_certificate", fields: { gstin: "27AAPFU0939F1ZV" } }).warnings.length, 0);
  assert.equal(normaliseAnswer({ doc_type: "alien_form", fields: {} }, "pan_card").doc_type, "pan_card");
  assert.equal(normaliseAnswer({ doc_type: "alien_form", fields: {} }).doc_type, "other");
});

test("turnover table and work order values are normalised", () => {
  const t = normaliseAnswer({
    doc_type: "ca_turnover_certificate",
    fields: { turnover_by_year: [{ financial_year: "2023-2024", turnover_inr: "2.5 crore" }, { financial_year: "bad", turnover_inr: 1 }] },
  });
  const row = t.fields.find((x) => x.key === "turnover_by_year");
  assert.deepEqual(row.value, [{ financial_year: "2023-24", turnover_inr: 25000000 }]);

  const w = normaliseAnswer({
    doc_type: "work_order",
    fields: { contract_value_inr: "₹ 12,50,000", start_date: "1-Apr-2024", delivery_scope_persons: "208", project_category: "Manpower Outsourcing" },
  });
  const wf = Object.fromEntries(w.fields.map((x) => [x.key, x]));
  assert.equal(wf.contract_value_inr.value, 1250000);
  assert.equal(wf.start_date.value, "2024-04-01");
  assert.equal(wf.delivery_scope_persons.value, 208);
  assert.equal(wf.project_category.value, "Manpower");
});

// ── Access rules ─────────────────────────────────────────────
test("visibility and edit access rules", () => {
  const org = oid(); const compA = oid(); const compB = oid();
  const owner = oid(); const collab = oid(); const observer = oid(); const stranger = oid();
  const doc = {
    org_id: org, company_id: compA, responsible_owner: owner, created_by: owner,
    collaborators: [collab], observers: [observer], visibility: "Private", edit_access: "Owner & Collaborators",
  };
  const u = (userId, extra = {}) => ({ userId, orgId: org, companyId: compA, role: "employee", ...extra });

  assert.equal(access.canRead(u(owner), doc), true);
  assert.equal(access.canRead(u(observer), doc), true);
  assert.equal(access.canEdit(u(observer), doc), false);
  assert.equal(access.canEdit(u(collab), doc), true);
  assert.equal(access.canRead(u(stranger), doc), false);
  assert.equal(access.canRead(u(stranger), { ...doc, visibility: "Team" }), true);
  assert.equal(access.canRead(u(stranger, { companyId: compB }), { ...doc, visibility: "Team" }), false);
  assert.equal(access.canRead(u(stranger, { companyId: compB }), { ...doc, visibility: "Organisation" }), true);
  assert.equal(access.canEdit(u(collab), { ...doc, edit_access: "Owner only" }), false);
  assert.equal(access.canEdit(u(stranger), { ...doc, visibility: "Organisation", edit_access: "All users" }), true);
  assert.equal(access.canManageAccess(u(collab), doc), false);
  assert.equal(access.canManageAccess(u(owner), doc), true);

  // Admins and other organisations
  assert.equal(access.canEdit(u(stranger, { role: "org_admin", companyId: null }), doc), true);
  assert.equal(access.canEdit(u(stranger, { role: "company_admin" }), doc), true);
  assert.equal(access.canRead(u(stranger, { role: "company_admin", companyId: compB }), doc), false);
  assert.equal(access.canRead({ ...u(owner), orgId: oid() }, doc), false);
});

test("readFilter always pins the organisation", () => {
  const org = oid();
  const f = access.readFilter({ userId: oid(), orgId: org, companyId: oid(), role: "employee" });
  assert.equal(String(f.org_id), org);
  assert.ok(Array.isArray(f.$or) && f.$or.length === 6);
  const admin = access.readFilter({ userId: oid(), orgId: org, role: "org_admin" }, { record_status: "Active" });
  assert.equal(admin.$or, undefined);
  assert.equal(admin.record_status, "Active");
  assert.throws(() => access.readFilter({ userId: oid() }), /Organisation context/);
});

// ── Key encryption ───────────────────────────────────────────
test("AI key encryption round-trips and never stores plain text", () => {
  const saved = process.env.AI_KEY_ENCRYPTION_KEY;
  process.env.AI_KEY_ENCRYPTION_KEY = "c".repeat(64);
  try {
    const { encrypt, decrypt } = require("../aiSettings/aiCrypto");
    const secret = "AIzaSyTEST-1234567890-abcdefghij";
    const enc = encrypt(secret);
    assert.ok(!enc.includes(secret));
    assert.notEqual(enc, encrypt(secret)); // random IV
    assert.equal(decrypt(enc), secret);
  } finally {
    if (saved === undefined) delete process.env.AI_KEY_ENCRYPTION_KEY; else process.env.AI_KEY_ENCRYPTION_KEY = saved;
  }
});