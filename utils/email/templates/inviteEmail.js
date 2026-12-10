// utils/email/templates/inviteEmail.js
// Sent when an admin invites a user or creates a unit admin.
const brand = require("../../brand");
const { layout, paragraph, detailsBox, button, esc } = require("./layout");

const inviteTemplate = ({
  name,
  companyName,
  roleName,
  departmentName,
  email,
  tempPassword,
}) => {
  const where = companyName ? ` to <strong>${esc(companyName)}</strong>` : "";
  const role  = roleName ? ` as <strong>${esc(roleName)}</strong>` : "";
  const dept  = departmentName ? ` in the <strong>${esc(departmentName)}</strong> department` : "";

  return layout({
    title:     `Your ${brand.name} account is ready`,
    preheader: `You've been added${companyName ? ` to ${companyName}` : ""} on ${brand.name}.`,
    signoff:   "Welcome aboard,",
    body:
      paragraph(`Hi ${esc(name || "there")},`) +
      paragraph(`You have been added${where}${role}${dept} on ${brand.name}.`) +
      detailsBox([
        ["Email", email],
        ["Temporary password", tempPassword],
      ]) +
      button(brand.loginUrl, `Sign in to ${brand.name}`) +
      paragraph("For your security, you'll be asked to set your own password the first time you sign in.") +
      paragraph(`<span style="color:#6b7280;font-size:13px;">If you did not expect this account, please contact your administrator.</span>`),
  });
};

module.exports = inviteTemplate;