// utils/email/templates/registrationReceived.js
// Sent right after a customer submits the sign-up form (before approval).
const brand = require("../../brand");
const { layout, paragraph, detailsBox, esc } = require("./layout");

exports.registrationReceivedSubject = () => `Thank you for registering with ${brand.name}`;

exports.registrationReceivedTemplate = ({ name, orgName, planName, workEmail }) =>
  layout({
    title:     `Thank you for registering with ${brand.name}`,
    preheader: `Your registration for ${orgName || "your organisation"} has been submitted.`,
    signoff:   "Best regards,",
    body:
      paragraph(`Hi ${esc(name)},`) +
      paragraph(`Your registration for <strong>${esc(orgName)}</strong> has been submitted successfully and is now under review by our team.`) +
      detailsBox([
        ["Organisation", orgName],
        ["Plan", planName],
        ["Organisation email", workEmail],
      ]) +
      paragraph("What happens next: once your account is approved, we'll email your sign-in details to your organisation email."),
  });