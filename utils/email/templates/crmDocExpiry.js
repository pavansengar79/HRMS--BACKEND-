// utils/email/templates/crmDocExpiry.js
// CRM — daily reminder of documents that expire soon (30 / 15 / 7 days, and on the day).

const brand = require("../../brand");
const { layout, paragraph, button, esc } = require("./layout");

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "";

const whenText = (days) => (days === 0 ? "Expires today" : days === 1 ? "Expires tomorrow" : `Expires in ${days} days`);

// docs: [{ doc_code, document, legal_name, valid_till, days }]
const crmDocExpiryTemplate = ({ name, docs = [] }) => {
  const rows = docs
    .map((d) => {
      const colour = d.days <= 7 ? "#dc2626" : d.days <= 15 ? "#d97706" : "#374151";
      return `<tr>
<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:14px;line-height:20px;"><strong>${esc(d.document)}</strong><br><span style="color:#6b7280;font-size:12px;">${esc(d.doc_code)} · ${esc(d.legal_name || "")}</span></td>
<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:14px;white-space:nowrap;">${esc(fmtDate(d.valid_till))}</td>
<td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;font-size:14px;white-space:nowrap;color:${colour};font-weight:bold;">${esc(whenText(d.days))}</td>
</tr>`;
    })
    .join("");

  const table = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:6px;margin:8px 0 20px;border-collapse:separate;">
<tr style="background:#f8fafc;"><td style="padding:10px 12px;font-size:12px;color:#6b7280;">Document</td><td style="padding:10px 12px;font-size:12px;color:#6b7280;">Valid till</td><td style="padding:10px 12px;font-size:12px;color:#6b7280;">Status</td></tr>
${rows}</table>`;

  const count = docs.length;
  const title = count === 1 ? "A document is about to expire" : `${count} documents are about to expire`;
  const body = [
    paragraph(`Hi <strong>${esc(name || "there")}</strong>,`),
    paragraph(`You are the owner of ${count === 1 ? "this document" : "these documents"} in the CRM Doc Library. Please renew ${count === 1 ? "it" : "them"} and upload the new copy, so your tender documents stay valid.`),
    table,
    button(`${brand.frontendUrl}/crm/`, "Open Doc Library"),
    paragraph(`<span style="color:#6b7280;font-size:13px;">You get this reminder 30, 15 and 7 days before a document expires, and on the day it expires.</span>`),
  ].join("");

  return { subject: `${brand.name} CRM: ${title}`, html: layout({ title, preheader: `${count} document(s) need renewal`, body }) };
};

module.exports = { crmDocExpiryTemplate };