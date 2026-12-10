// utils/email/templates/layout.js
// Shared 1B email layout. Tables + inline styles so it renders the same in
// Gmail, Outlook and phone mail apps.

const brand = require("../../brand");

const { navy, orange } = brand.colors;

// Escape values that come from users (names, organisation names) before
// putting them into HTML.
const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const paragraph = (html) =>
  `<p style="margin:0 0 14px;font-size:15px;line-height:24px;">${html}</p>`;

// rows: [[label, value], ...] — values are escaped here.
const detailsBox = (rows) => {
  const lines = rows
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([label, value]) => `<span style="color:#6b7280;">${esc(label)}:</span> <strong>${esc(value)}</strong>`)
    .join("<br>");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e5e7eb;border-left:4px solid ${orange};border-radius:6px;margin:8px 0 20px;"><tr><td style="padding:14px 18px;font-size:14px;line-height:24px;">${lines}</td></tr></table>`;
};

const button = (href, label) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;"><tr><td style="background:${navy};border-radius:6px;"><a href="${esc(href)}" target="_blank" style="display:inline-block;padding:12px 28px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table>`;

// title and preheader are plain text (escaped). body is HTML built with the helpers above.
const layout = ({ title, preheader = "", body, signoff = "Best regards," }) => `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f5f8;">
<span style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f8;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
<tr><td style="height:5px;background:${orange};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:28px 32px 8px;"><img src="${brand.logoUrl}" width="59" height="96" alt="${brand.name}" style="display:block;border:0;"></td></tr>
<tr><td align="center" style="padding:0 32px 20px;font-size:13px;color:#6b7280;">${esc(brand.tagline)}</td></tr>
<tr><td style="padding:0 32px;"><h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:${navy};">${esc(title)}</h1>${body}</td></tr>
<tr><td style="padding:24px 32px 28px;font-size:14px;line-height:22px;color:#374151;">Need help? Write to us at <a href="mailto:${brand.supportEmail}" style="color:${navy};">${brand.supportEmail}</a>.<br><br>${esc(signoff)}<br><strong>Team ${brand.name}</strong></td></tr>
<tr><td align="center" style="background:${navy};padding:16px 32px;font-size:12px;line-height:18px;color:#cbd5e1;"><strong style="color:#ffffff;">${brand.name}</strong> &mdash; ${esc(brand.tagline)}<br><a href="${brand.website}" style="color:#cbd5e1;">${brand.website.replace(/^https?:\/\//, "")}</a></td></tr>
</table>
</td></tr></table>
</body>
</html>`;

module.exports = { layout, paragraph, detailsBox, button, esc };
