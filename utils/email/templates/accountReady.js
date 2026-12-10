// utils/email/templates/accountReady.js
// Sent when a customer account is approved / created: org admin sign-in details.
const brand = require("../../brand");
const { layout, paragraph, detailsBox, button, esc } = require("./layout");

exports.accountReadySubject = () => `Welcome to ${brand.name} – Your account is ready`;

exports.accountReadyTemplate = ({ name, orgName, planName, email, password }) =>
  layout({
    title:     `Your ${brand.name} account is ready`,
    preheader: `Your ${brand.name} account for ${orgName || "your organisation"} is ready. Sign in to get started.`,
    signoff:   "Welcome aboard,",
    body:
      paragraph(`Hi ${esc(name)},`) +
      paragraph(`Welcome to ${brand.name}! Your account for <strong>${esc(orgName)}</strong> has been approved and is ready to use.`) +
      detailsBox([
        ["Organisation", orgName],
        ["Plan", planName],
        ["Email", email],
        ["Temporary password", password],
      ]) +
      button(brand.loginUrl, `Sign in to ${brand.name}`) +
      paragraph("You'll be asked to set your own password the first time you sign in.") +
      paragraph(`<strong>Get started in 3 steps</strong><br>1. Sign in and set your password<br>2. Add your company, units and departments<br>3. Add your employees and activate their login`),
  });