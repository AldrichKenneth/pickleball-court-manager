import { HttpError } from '../lib/errors.js';

// validate({ body, query, params }) with Zod schemas.
// Express 5 makes req.query read-only, so parsed values go on req.valid instead.
export function validate(schemas) {
  return (req, _res, next) => {
    const valid = {};
    const errors = [];
    for (const key of ['params', 'query', 'body']) {
      if (!schemas[key]) continue;
      const result = schemas[key].safeParse(req[key]);
      if (result.success) {
        valid[key] = result.data;
      } else {
        for (const issue of result.error.issues) {
          errors.push({ path: [key, ...issue.path].join('.'), message: issue.message });
        }
      }
    }
    if (errors.length) throw new HttpError(400, 'Please fix the highlighted fields.', errors);
    req.valid = valid;
    next();
  };
}
