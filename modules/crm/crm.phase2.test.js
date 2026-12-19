// modules/crm/crm.phase2.test.js
// Unit tests for CRM Phase 2 helpers (no database, no network).

const test = require("node:test");
const assert = require("node:assert/strict");

const { cleanFields } = require("./common/fieldRules");
const { monthsBetween, withCounts, KINDS } = require("./records/records.service");
const { nameKey } = require("./records/records.model");
const defaults = require("./refList/refList.defaults");
const permissions = require("./crm.permissions");

const d = (iso) => new Date(`${iso}T00:00:00.000Z`);

test("contract duration in months, both days counted", () => {
  assert.equal(monthsBetween(d("2020-03-30"), d("2023-03-31")), 36);
  assert.equal(monthsBetween(d("2025-04-01"), d("2027-03-31")), 24);
  assert.equal(monthsBetween(d("2025-04-01"), d("2025-04-30")), 1);
  assert.equal(monthsBetween(d("2025-04-01"), null), null);
  assert.equal(monthsBetween(null, d("2025-04-01")), null);
});

test("names match whatever the case, spaces or punctuation", () => {
  assert.equal(nameKey("Directorate of Tourism,  Govt. of Bihar"), "directorate of tourism govt of bihar");
  assert.equal(nameKey("PATNA MUNICIPAL CORPORATION."), nameKey("Patna Municipal Corporation"));
  assert.notEqual(nameKey("UPPCL"), nameKey("UPPCL Lucknow"));
});

test("new field types: whole number, phone, SAC/HSN, free list", () => {
  const rules = { n: "int", p: "phone", s: "sac", k: "textlist:3" };
  const ok = cleanFields({ n: "1,200", p: "+91 98765 43210", s: "9985 13", k: "Mazdoor, helper; sweeper, HELPER" }, rules);
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.values.n, 1200);
  assert.equal(ok.values.s, "998513");
  assert.deepEqual(ok.values.k, ["Mazdoor", "helper", "sweeper"]);

  const bad = cleanFields({ n: "2.5", p: "call me", s: "12", k: "a,b,c,d" }, rules);
  assert.deepEqual(Object.keys(bad.errors).sort(), ["k", "n", "p", "s"]);

  const empty = cleanFields({ n: "", k: "" }, rules);
  assert.deepEqual(empty.values, { n: null, k: [] });
});

test("customers and catalogue items count their contracts", () => {
  const contracts = [
    { customer_id: "c1", catalogue_item_id: "i1", contract_value_inr: 100, status: "Running" },
    { customer_id: "c1", catalogue_item_id: null, contract_value_inr: 50, status: "Completed" },
    { customer_id: "c2", catalogue_item_id: "i1", contract_value_inr: null, status: "Completed" },
  ];
  const [c1, c2] = withCounts("customers", [{ _id: "c1" }, { _id: "c2" }], contracts);
  assert.deepEqual([c1.total_contracts, c1.total_contract_value_inr, c1.running_contracts], [2, 150, 1]);
  assert.deepEqual([c2.total_contracts, c2.total_contract_value_inr], [1, 0]);
  const [i1] = withCounts("catalogue", [{ _id: "i1" }], contracts);
  assert.deepEqual([i1.contracts_executed, i1.total_value_executed_inr], [2, 100]);
});

test("every dropdown used by Phase 2 exists", () => {
  const extra = ["Record_Status_Active"];
  for (const kind of Object.values(KINDS)) {
    for (const type of Object.values(kind.rules)) {
      const m = /^enum(?:list)?:(.+)$/.exec(type);
      if (m && !extra.includes(m[1])) assert.ok(defaults[m[1]], `list ${m[1]} is missing`);
    }
    for (const f of kind.required) assert.ok(kind.rules[f], `${f} has a rule`);
  }
  assert.equal(defaults.Client_Sector.length, 11);
});

test("Phase 2 permissions are defined for read, create and update", () => {
  const list = permissions.CRM_PERMISSIONS || permissions;
  const slugs = (Array.isArray(list) ? list : []).map((p) => p.slug || `${p.module}.${p.resource}.${p.action}`);
  for (const k of ["catalogue", "customers", "contracts"]) {
    for (const a of ["read", "create", "update"]) assert.ok(slugs.includes(`crm.${k}.${a}`), `crm.${k}.${a}`);
  }
});