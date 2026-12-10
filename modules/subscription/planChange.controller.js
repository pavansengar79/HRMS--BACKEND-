// modules/subscription/planChange.controller.js
const service = require("./planChange.service");

const ip = (req) =>
  req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket?.remoteAddress || null;

// POST /api/v1/subscriptions/plan-change/request   (Org Admin)
exports.createRequest = async (req, res, next) => {
  try {
    const request = await service.createRequest(req.user, req.body || {});
    res.status(201).json({
      success: true,
      message: "Plan change request submitted — awaiting Super Admin approval",
      data: request,
    });
  } catch (err) { next(err); }
};

// GET /api/v1/subscriptions/plan-change/my-requests   (Org Admin)
exports.getMyRequests = async (req, res, next) => {
  try {
    res.json({ success: true, data: await service.getMyRequests(req.user) });
  } catch (err) { next(err); }
};

// PATCH /api/v1/subscriptions/plan-change/my-requests/:id/cancel   (Org Admin)
exports.cancelMyRequest = async (req, res, next) => {
  try {
    const request = await service.cancelMyRequest(req.user, req.params.id);
    res.json({ success: true, message: "Request cancelled", data: request });
  } catch (err) { next(err); }
};

// GET /api/v1/subscriptions/plan-change/requests?status=Pending   (Super Admin)
exports.getAllRequests = async (req, res, next) => {
  try {
    res.json({ success: true, data: await service.getAllRequests(req.query || {}) });
  } catch (err) { next(err); }
};

// PATCH /api/v1/subscriptions/plan-change/requests/:id/approve   (Super Admin)
exports.approveRequest = async (req, res, next) => {
  try {
    const request = await service.approveRequest(req.params.id, req.user, req.body || {}, ip(req));
    res.json({
      success: true,
      message: `Approved — plan changed to ${request.requested_plan_name}. Users see the new menus after they sign in again.`,
      data: request,
    });
  } catch (err) { next(err); }
};

// PATCH /api/v1/subscriptions/plan-change/requests/:id/reject   (Super Admin)
exports.rejectRequest = async (req, res, next) => {
  try {
    const request = await service.rejectRequest(req.params.id, req.user, req.body || {});
    res.json({ success: true, message: "Request rejected", data: request });
  } catch (err) { next(err); }
};