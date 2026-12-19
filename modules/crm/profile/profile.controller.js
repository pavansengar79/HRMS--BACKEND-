// modules/crm/profile/profile.controller.js

const service = require("./profile.service");
const docs = require("../documents/document.service");
const records = require("../records/records.service");
const { handle } = require("../common/http");

const withReadiness = async (user, profile) => {
  const doc = await service.loadProfile(user, profile._id);
  const [readiness, experience] = await Promise.all([docs.readinessForProfile(user, doc), records.experience(user, doc)]);
  return { ...profile, document_readiness: readiness, experience };
};

exports.companies = handle(async (req, res) => {
  res.json({ success: true, data: await service.listCompanies(req.user) });
});

exports.users = handle(async (req, res) => {
  res.json({ success: true, data: await service.listUsers(req.user) });
});

exports.list = handle(async (req, res) => {
  res.json({ success: true, data: await service.listProfiles(req.user, req.query) });
});

exports.create = handle(async (req, res) => {
  const profile = await service.createProfile(req.user, req.body);
  res.status(201).json({ success: true, message: `Seller profile ${profile.profile_code} created`, data: await withReadiness(req.user, profile) });
});

exports.get = handle(async (req, res) => {
  const profile = await service.getProfile(req.user, req.params.id);
  res.json({ success: true, data: await withReadiness(req.user, profile) });
});

exports.update = handle(async (req, res) => {
  const { profile, changed } = await service.updateProfile(req.user, req.params.id, req.body);
  res.json({ success: true, message: changed ? "Profile saved" : "Nothing changed", data: await withReadiness(req.user, profile) });
});

exports.turnover = handle(async (req, res) => {
  const { profile, changed } = await service.setTurnover(req.user, req.params.id, req.body);
  res.json({ success: true, message: changed ? "Turnover saved" : "Nothing changed", data: await withReadiness(req.user, profile) });
});

exports.contacts = handle(async (req, res) => {
  const { profile, changed } = await service.setContacts(req.user, req.params.id, req.body);
  res.json({ success: true, message: changed ? "Contacts saved" : "Nothing changed", data: await withReadiness(req.user, profile) });
});

exports.archive = handle(async (req, res) => {
  const archived = req.body?.archived !== false;
  const profile = await service.archiveProfile(req.user, req.params.id, req.body || {});
  res.json({ success: true, message: archived ? "Profile archived" : "Profile restored", data: profile });
});

exports.history = handle(async (req, res) => {
  res.json({ success: true, data: await service.profileHistory(req.user, req.params.id, req.query.limit) });
});

exports.experience = handle(async (req, res) => {
  const doc = await service.loadProfile(req.user, req.params.id);
  res.json({ success: true, data: await records.experience(req.user, doc) });
});