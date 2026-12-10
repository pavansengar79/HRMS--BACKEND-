// src/utils/email/templates/credentials.js
// Sign-in details for a new user (employee login, tenant account).
const brand = require("../../brand");
const { layout, paragraph, detailsBox, button, esc } = require("./layout");

exports.credentialsTemplate = ({ name, email, password, companyName }) =>
  layout({
    title:     `Your ${brand.name} account is ready`,
    preheader: `Your sign-in details for ${brand.name}.`,
    signoff:   "Welcome aboard,",
    body:
      paragraph(`Hi ${esc(name)},`) +
      paragraph(
        companyName
          ? `Your ${brand.name} account for <strong>${esc(companyName)}</strong> has been created.`
          : `Your ${brand.name} account has been created.`
      ) +
      detailsBox([
        ["Email", email],
        ["Temporary password", password],
      ]) +
      button(brand.loginUrl, `Sign in to ${brand.name}`) +
      paragraph("You'll be asked to set your own password the first time you sign in.") +
      paragraph(`<span style="color:#6b7280;font-size:13px;">If you did not expect this email, please contact your HR team.</span>`),
  });