// src/utils/email/templates/forgotPassword.js
const brand = require("../../brand");
const { layout, paragraph, button, esc } = require("./layout");

exports.forgotPasswordTemplate = ({ name, resetLink }) =>
  layout({
    title:     `Reset your ${brand.name} password`,
    preheader: "Use the link inside to set a new password. It expires in 1 hour.",
    signoff:   "Best regards,",
    body:
      paragraph(`Hi ${esc(name)},`) +
      paragraph(`We received a request to reset your ${brand.name} password.`) +
      button(resetLink, "Reset password") +
      paragraph("This link will expire in <strong>1 hour</strong>.") +
      paragraph(`<span style="color:#6b7280;font-size:13px;">If you did not request this, please ignore this email. Your password will not be changed.</span>`),
  });