// modules/crm/common/http.js
//
// Small helpers shared by CRM controllers.
//   fieldError(errors, labels) → 400 error that also carries { field: message }
//   handle(fn)                  → express handler; sends field errors as
//                                 { success:false, message, errors } and passes
//                                 everything else to the normal error handler.

const AppError = require("../../../utils/appError");

const fieldError = (errors = {}, labels = {}) => {
  const parts = Object.entries(errors).map(([f, m]) => `${labels[f] || f}: ${m}`);
  const err = new AppError(parts.length === 1 ? parts[0] : `Please fix ${parts.length} fields — ${parts.join("; ")}`, 400);
  err.fieldErrors = errors;
  return err;
};

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.fieldErrors) {
      return res.status(400).json({ success: false, statusCode: 400, message: err.message, errors: err.fieldErrors });
    }
    return next(err);
  }
};

module.exports = { fieldError, handle };