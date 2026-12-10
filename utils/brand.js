// utils/brand.js
// Single place for the product name and contact details used in emails.
// Change a value here and every email picks it up.

const frontendUrl = (process.env.FRONTEND_URL || "https://1bsoft.org").replace(/\/+$/, "");

module.exports = {
  name:         "1B",
  tagline:      "One place for all your people work.",
  supportEmail: "support@1bsoft.org",
  website:      "https://1bsoft.org",
  frontendUrl,
  loginUrl:     `${frontendUrl}/auth/login/`,
  logoUrl:      `${frontendUrl}/email/1b-logo.png`,
  colors: {
    navy:   "#003056",
    orange: "#F48220",
  },
};
