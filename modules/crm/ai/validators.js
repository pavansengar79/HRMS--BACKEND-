// modules/crm/ai/validators.js
//
// Format checks for Indian business identifiers and value normalisation.
// Each check returns { value, valid, message } — value is cleaned up.

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const upper = (v) => String(v ?? "").toUpperCase().replace(/\s+/g, "");

// GSTIN: 2-digit state + PAN + entity no. + "Z" + checksum (mod 36).
const gstinChecksumOk = (g) => {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = CHARS.indexOf(g[i]);
    if (val < 0) return false;
    const product = val * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36] === g[14];
};

const result = (value, valid, message = null) => ({ value, valid, message });

const checks = {
  gstin: (v) => {
    const g = upper(v);
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return result(g, false, "GSTIN format looks wrong (15 characters, e.g. 09AAACB1234C1Z5)");
    if (!gstinChecksumOk(g)) return result(g, false, "GSTIN check digit does not match — please verify");
    return result(g, true);
  },
  pan: (v) => {
    const p = upper(v);
    return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p) ? result(p, true) : result(p, false, "PAN format looks wrong (e.g. AAACB1234C)");
  },
  ifsc: (v) => {
    const s = upper(v);
    return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s) ? result(s, true) : result(s, false, "IFSC format looks wrong (e.g. SBIN0001234)");
  },
  cin: (v) => {
    const s = upper(v);
    if (/^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/.test(s)) return result(s, true);
    if (/^[A-Z]{3}-[0-9]{4}$/.test(s)) return result(s, true); // LLPIN
    return result(s, false, "CIN / LLPIN format looks wrong");
  },
  udyam: (v) => {
    const s = upper(v);
    return /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/.test(s) ? result(s, true) : result(s, false, "Udyam number format looks wrong (e.g. UDYAM-UP-29-0012345)");
  },
  email: (v) => {
    const s = String(v ?? "").trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? result(s, true) : result(s, false, "Email looks wrong");
  },
};

// "31/12/2026", "31-Dec-2026", "2026-12-31" → "2026-12-31"
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");
const toIsoDate = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); // Indian order: day first
  if (m) return valid(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[\s/.-]+([A-Za-z]{3,9})[\s/.,-]+(\d{4})$/);
  if (m) {
    const name = m[2].toLowerCase();
    const month = MONTHS[name.slice(0, 4)] || MONTHS[name.slice(0, 3)];
    if (month) return valid(+m[3], month, +m[1]);
  }
  return null;
  function valid(y, mo, d) {
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
  }
};

// "₹ 1,23,45,678.50", "1.2 crore", "45 lakh" → number
const toAmount = (v) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).toLowerCase().replace(/[₹,\s]|rs\.?|inr/g, "");
  const m = s.match(/^(-?\d+(?:\.\d+)?)(crore|cr|lakh|lac|l)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const mult = m[2] ? (m[2].startsWith("c") ? 1e7 : 1e5) : 1;
  return Math.round(n * mult * 100) / 100;
};

const toInt = (v) => {
  const n = toAmount(v);
  return n === null ? null : Math.round(n);
};

module.exports = { checks, toIsoDate, toAmount, toInt, gstinChecksumOk };