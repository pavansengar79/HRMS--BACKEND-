// modules/crm/refList/refList.service.js

const AppError = require("../../../utils/appError");
const CRMRefList = require("./refList.model");
const DEFAULTS = require("./refList.defaults");
const { toObjectId } = require("../common/access");

// Returns { listName: [values] } — defaults first, then the organisation's own values.
// `names` (optional) limits the result to those lists.
const getLists = async (user, names = []) => {
  const wanted = names.length ? names.filter((n) => DEFAULTS[n]) : Object.keys(DEFAULTS);
  const extra = await CRMRefList.find({
    org_id: toObjectId(user.orgId),
    list_name: { $in: wanted },
    is_active: true,
  })
    .sort({ sort_order: 1, item_value: 1 })
    .lean();

  const result = {};
  for (const name of wanted) {
    const own = extra.filter((e) => e.list_name === name);
    const values = [...DEFAULTS[name]];
    for (const e of own) if (!values.includes(e.item_value)) values.push(e.item_value);
    result[name] = values;
  }
  return { lists: result, custom: extra.map(({ _id, list_name, item_value }) => ({ _id, list_name, item_value })) };
};

const addValue = async (user, { list_name, item_value }) => {
  if (!DEFAULTS[list_name]) throw new AppError(`Unknown list "${list_name}"`, 400);
  const value = String(item_value || "").trim();
  if (!value) throw new AppError("Value is required", 400);
  if (DEFAULTS[list_name].includes(value)) throw new AppError(`"${value}" is already in ${list_name}`, 409);

  const existing = await CRMRefList.findOne({ org_id: toObjectId(user.orgId), list_name, item_value: value });
  if (existing) {
    if (existing.is_active) throw new AppError(`"${value}" is already in ${list_name}`, 409);
    existing.is_active = true;
    await existing.save();
    return existing;
  }
  return CRMRefList.create({ org_id: toObjectId(user.orgId), list_name, item_value: value, created_by: toObjectId(user.userId) });
};

// Default values cannot be removed; organisation values are switched off.
const removeValue = async (user, id) => {
  const doc = await CRMRefList.findOne({ _id: toObjectId(id), org_id: toObjectId(user.orgId) });
  if (!doc) throw new AppError("Value not found", 404);
  doc.is_active = false;
  await doc.save();
  return doc;
};

module.exports = { getLists, addValue, removeValue };