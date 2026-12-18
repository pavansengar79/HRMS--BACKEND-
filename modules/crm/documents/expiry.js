// modules/crm/documents/expiry.js
//
// Expiry maths for Doc Library (same rules as the requirement workbook):
//   no Valid_Till   → "No expiry set"
//   days < 0        → "Expired"
//   days <= 30      → "Expiring ≤30 days"
//   otherwise       → "Valid"
// Days are counted on Indian dates (IST), so a document valid till
// 31 Dec is still valid on 31 Dec in India.

const DAY = 24 * 60 * 60 * 1000;
const IST_OFFSET = 5.5 * 60 * 60 * 1000;
const EXPIRING_DAYS = 30;

// Email reminders: 30, 15 and 7 days before, and on the day it expires.
const ALERT_DAYS = [30, 15, 7, 0];

const VALIDITY = {
  NONE: "No expiry set",
  EXPIRED: "Expired",
  EXPIRING: "Expiring ≤30 days",
  VALID: "Valid",
};

// Midnight UTC of today's date in India.
const todayIST = (now = new Date()) => {
  const d = new Date(now.getTime() + IST_OFFSET);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

// Dates are stored as midnight UTC of the calendar date.
const dateOnly = (value) => {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};

const daysToExpiry = (validTill, now = new Date()) => {
  const v = dateOnly(validTill);
  return v === null ? null : Math.round((v - todayIST(now)) / DAY);
};

const validityStatus = (validTill, now = new Date()) => {
  const days = daysToExpiry(validTill, now);
  if (days === null) return VALIDITY.NONE;
  if (days < 0) return VALIDITY.EXPIRED;
  if (days <= EXPIRING_DAYS) return VALIDITY.EXPIRING;
  return VALIDITY.VALID;
};

// Which reminder is due now (30 / 15 / 7 / 0), or null.
// Only the nearest one is sent, so a document added with 5 days left
// gets one email, not three.
const dueAlert = (validTill, alreadySent = [], now = new Date()) => {
  const days = daysToExpiry(validTill, now);
  if (days === null || days < 0) return null;
  const bucket = [...ALERT_DAYS].sort((a, b) => a - b).find((t) => days <= t);
  if (bucket === undefined || alreadySent.includes(bucket)) return null;
  return bucket;
};

// Mark this reminder and every earlier (bigger) one as sent.
const markSent = (bucket, alreadySent = []) =>
  [...new Set([...alreadySent, ...ALERT_DAYS.filter((t) => t >= bucket)])].sort((a, b) => b - a);

module.exports = { VALIDITY, ALERT_DAYS, EXPIRING_DAYS, todayIST, dateOnly, daysToExpiry, validityStatus, dueAlert, markSent };