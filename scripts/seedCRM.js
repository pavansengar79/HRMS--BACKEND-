#!/usr/bin/env node
// scripts/seedCRM.js
//
// Adds the CRM module to a database WITHOUT touching anything else:
//   1. makes sure the "crm" Module exists (name/description kept if present)
//   2. upserts the CRM permissions (modules/crm/crm.permissions.js)
//   3. adds those permissions to the system roles org_admin and company_admin
//      ($addToSet — existing permissions of the roles are not changed)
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
const { CRM_PERMISSIONS, CRM_ROLES } = require("../modules/crm/crm.permissions");

const confirm = (question) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => { rl.close(); resolve(/^y(es)?$/i.test(answer.trim())); });
  });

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

  return { permissions: permIds.length, rolesUpdated: result.modifiedCount, rolesMatched: result.matchedCount };
};

const main = async () => {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is not set");
  const dbName = (process.env.MONGO_URI.split("/").pop() || "").split("?")[0] || "(default)";
  if (!process.argv.includes("--force")) {
    const ok = await confirm(`Add CRM module permissions to database "${dbName}"? (yes/no) `);
    if (!ok) { console.log("Cancelled."); return; }
  }
  await mongoose.connect(process.env.MONGO_URI);
  const r = await seedCRM();
  console.log(`✅ CRM module ready — ${r.permissions} permissions, ${r.rolesUpdated}/${r.rolesMatched} system roles updated`);
};

if (require.main === module) {
  main()
    .catch((err) => { console.error("❌ seedCRM failed:", err.message); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { seedCRM };