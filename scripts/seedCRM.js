#!/usr/bin/env node
// scripts/seedCRM.js
//
// Adds the CRM module to a database WITHOUT touching anything else:
//   1. makes sure the "crm" Module exists (name/description kept if present)
//   2. upserts the CRM permissions (modules/crm/crm.permissions.js)
//   3. adds those permissions to the system roles org_admin and company_admin
//      ($addToSet — existing permissions of the roles are not changed)
//   4. creates the default CRM plans (modules/crm/crm.plans.js) only if a plan
//      with the same name does not exist — existing plans are never changed
//
// Safe to run many times. Usage:
//   node scripts/seedCRM.js            (asks before writing)
//   node scripts/seedCRM.js --force    (no question)

const mongoose = require("mongoose");
const readline = require("readline");
const dns = require("dns");
require("dotenv").config();

// Same as server.js: use DNS_SERVERS so mongodb+srv works on networks that block SRV lookups
if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(",").map((s) => s.trim()).filter(Boolean));

const Module     = require("../modules/module/models/module.model");
const Permission = require("../modules/permission/permission.model");
const Role       = require("../modules/role/role.model");
const Plan       = require("../modules/plan/models/plan.model");
const { CRM_PERMISSIONS, CRM_ROLES } = require("../modules/crm/crm.permissions");
const { CRM_PLANS } = require("../modules/crm/crm.plans");

const confirm = (question) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => { rl.close(); resolve(/^y(es)?$/i.test(answer.trim())); });
  });

// Creates missing CRM plans. A plan that already exists (same name) is skipped untouched.
const seedCrmPlans = async () => {
  const modules = await Module.find({}, "_id slug").lean();
  const slugToId = Object.fromEntries(modules.map((m) => [m.slug, m._id]));
  const created = [];
  const skipped = [];

  for (const def of CRM_PLANS) {
    const exists = await Plan.findOne({ name: def.name, is_deleted: false }).select("_id").lean();
    if (exists) { skipped.push(def.name); continue; }

    const { moduleSlugs, ...rest } = def;
    const missing = moduleSlugs.filter((s) => !slugToId[s]);
    if (missing.length) {
      console.warn(`⚠️  Plan "${def.name}" not created — modules missing: ${missing.join(", ")} (run npm run seed first)`);
      continue;
    }
    await Plan.create({ ...rest, modules: moduleSlugs.map((s) => slugToId[s]) });
    created.push(def.name);
  }
  return { created, skipped };
};

const seedCRM = async () => {
  await Module.updateOne(
    { slug: "crm" },
    { $setOnInsert: { slug: "crm", name: "CRM", description: "Seller profile, documents, catalogue, customers, contracts and inventory for bids", is_active: true } },
    { upsert: true }
  );

  for (const p of CRM_PERMISSIONS) {
    await Permission.updateOne({ name: p.name }, { $set: { ...p, is_active: true } }, { upsert: true });
  }
  const permIds = (await Permission.find({ name: { $in: CRM_PERMISSIONS.map((p) => p.name) } }, "_id")).map((p) => p._id);

  const result = await Role.updateMany(
    { slug: { $in: CRM_ROLES }, isSystem: true },
    { $addToSet: { permissions: { $each: permIds } } }
  );

  const plans = await seedCrmPlans();

  return { permissions: permIds.length, rolesUpdated: result.modifiedCount, rolesMatched: result.matchedCount, plans };
};

const main = async () => {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set");
  const dbName = (process.env.MONGO_URI.split("/").pop() || "").split("?")[0] || "(default)";
  if (!process.argv.includes("--force")) {
    const ok = await confirm(`Add CRM module permissions and plans to database "${dbName}"? (yes/no) `);
    if (!ok) { console.log("Cancelled."); return; }
  }
  await mongoose.connect(process.env.MONGO_URI);
  const r = await seedCRM();
  console.log(`✅ CRM module ready — ${r.permissions} permissions, ${r.rolesUpdated}/${r.rolesMatched} system roles updated`);
  console.log(`   Plans created: ${r.plans.created.join(", ") || "none"} | already there (not changed): ${r.plans.skipped.join(", ") || "none"}`);
};

if (require.main === module) {
  main()
    .catch((err) => { console.error("❌ seedCRM failed:", err.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { seedCRM, seedCrmPlans };