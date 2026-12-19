import mongoose from 'mongoose';
import { HttpError } from '../lib/errors.js';

export function notFoundHandler(req, _res, next) {
  next(new HttpError(404, `No route for ${req.method} ${req.originalUrl}`));
}

// Every error leaves the API as { message, errors }.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message, errors: err.errors });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ message: `Invalid ${err.path}.`, errors: [] });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const errors = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
    return res.status(400).json({ message: 'Validation failed.', errors });
  }
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'value';
    return res.status(409).json({ message: `That ${field} is already in use.`, errors: [] });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Request body is not valid JSON.', errors: [] });
  }
  // Body-parser and similar errors that are the caller's fault (too large, wrong encoding) carry their own 4xx status.
  const status = err?.status ?? err?.statusCode;
  if (Number.isInteger(status) && status >= 400 && status < 500 && err.expose === true) {
    const message = status === 413 ? 'That request is too large.' : 'The request could not be read.';
    return res.status(status).json({ message, errors: [] });
  }
  // Anything else is a bug or an outage: always leave a trace (also in production), never in the response.
  console.error(`Unhandled error on ${req?.method} ${req?.originalUrl}:`, err);
  return res.status(500).json({ message: 'Something went wrong on the server.', errors: [] });
}
