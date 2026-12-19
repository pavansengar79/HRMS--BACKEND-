// modules/crm/common/fieldRules.js
//
// Cleans and checks the fields a user sends for a CRM record.
// Each entity declares rules like:
//   { gstin: "id:gstin", net_worth_inr: "amount", constitution: "enum:Constitution" }
// Types:
//   text[:max]  trimmed text (default max 500)
//   id:<check>  gstin | pan | ifsc | cin | udyam (validators.js)
//   email | url | date | amount | int | phone | sac
//   textlist[:max]       several free-text values (array or "a, b; c")
//   enum:<RefList>       one value of that dropdown (defaults + organisation values)
//   enumlist:<RefList>   several values of that dropdown
// Empty values ("" / null) clear the field.
// Returns { values, errors } — errors is { field: message }.

const { checks, toIsoDate, toAmount } = require("../ai/validators");

const isEmpty = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

const emptyFor = (type) => {
  if (type.startsWith("enumlist:") || type.startsWith("textlist")) return [];
  if (type === "date" || type === "amount" || type === "int") return null;
  return "";
};

const cleanOne = (type, raw, lists) => {
  if (isEmpty(raw) || (Array.isArray(raw) && raw.length === 0)) return { value: emptyFor(type) };

  const [kind, arg] = type.split(":");
  switch (kind) {
    case "text": {
      const max = Number(arg) || 500;
      const s = String(raw).trim();
      return s.length > max ? { error: `Must be at most ${max} characters` } : { value: s };
    }
    case "id": {
      const r = checks[arg](raw);
      return r.valid ? { value: r.value } : { error: r.message };
    }
    case "email": {
      const r = checks.email(raw);
      return r.valid ? { value: r.value } : { error: r.message };
    }
    case "url": {
      const s = String(raw).trim();
      return /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s) ? { value: s } : { error: "Website looks wrong (e.g. www.example.com)" };
    }
    case "date": {
      const iso = toIsoDate(raw);
      return iso ? { value: new Date(`${iso}T00:00:00.000Z`) } : { error: "Date could not be understood" };
    }
    case "amount": {
      const n = toAmount(raw);
      if (n === null) return { error: "Amount could not be understood" };
      return n < 0 ? { error: "Amount cannot be negative" } : { value: n };
    }
    case "int": {
      const n = toAmount(raw);
      if (n === null || !Number.isInteger(n)) return { error: "Enter a whole number" };
      return n < 0 ? { error: "Cannot be negative" } : { value: n };
    }
    case "phone": {
      const v = String(raw).trim();
      return /^[+0-9][0-9 -]{6,18}$/.test(v) ? { value: v } : { error: "Phone number looks wrong" };
    }
    case "sac": {
      const v = String(raw).replace(/\s+/g, "");
      return /^[0-9]{4,8}$/.test(v) ? { value: v } : { error: "SAC / HSN code must be 4 to 8 digits" };
    }
    case "textlist": {
      const max = Number(arg) || 50;
      const arr = (Array.isArray(raw) ? raw : String(raw).split(/[;,\n]/)).map((v) => String(v).trim()).filter(Boolean);
      const seen = new Set();
      const uniq = arr.filter((v) => !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
      return uniq.length > max ? { error: `At most ${max} values` } : { value: uniq.map((v) => v.slice(0, 100)) };
    }
    case "enum": {
      const s = String(raw).trim();
      const allowed = lists?.[arg] || [];
      return allowed.includes(s) ? { value: s } : { error: `Choose one of the ${arg.replace(/_/g, " ")} values` };
    }
    case "enumlist": {
      const arr = (Array.isArray(raw) ? raw : String(raw).split(/[;,]/)).map((v) => String(v).trim()).filter(Boolean);
      const allowed = lists?.[arg] || [];
      const bad = arr.filter((v) => !allowed.includes(v));
      return bad.length ? { error: `Not a ${arg.replace(/_/g, " ")} value: ${bad.join(", ")}` } : { value: [...new Set(arr)] };
    }
    default:
      return { error: "Unknown field type" };
  }
};

// Only fields present in `body` are cleaned (partial update).
const cleanFields = (body = {}, rules = {}, lists = {}) => {
  const values = {};
  const errors = {};
  for (const [field, type] of Object.entries(rules)) {
    if (!Object.prototype.hasOwnProperty.call(body, field)) continue;
    const r = cleanOne(type, body[field], lists);
    if (r.error) errors[field] = r.error;
    else values[field] = r.value;
  }
  return { values, errors };
};

// Names of the dropdown lists a rule set needs.
const listsNeeded = (rules = {}) =>
  [...new Set(Object.values(rules).filter((t) => /^enum(list)?:/.test(t)).map((t) => t.split(":")[1]))];

module.exports = { cleanFields, cleanOne, listsNeeded, isEmpty };