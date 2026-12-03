/**
 * Request validation with Zod.
 *   app.post('/x', validate({ body: z.object({ name: z.string().min(1) }) }), handler)
 * On failure responds 400 with a per-field error map the UI can show under each input.
 */
const { z } = require('zod');

function validate(schemas) {
  return (req, res, next) => {
    for (const part of ['body', 'query', 'params']) {
      if (!schemas[part]) continue;
      const result = schemas[part].safeParse(req[part] ?? {});
      if (!result.success) {
        const details = {};
        for (const issue of result.error.issues) details[issue.path.join('.') || part] = issue.message;
        return res.status(400).json({ status: 'error', message: 'Please check the highlighted fields', details });
      }
      if (part === 'body') req.body = result.data;
      else Object.defineProperty(req, part, { value: result.data, writable: true });
    }
    next();
  };
}

// Reusable field helpers
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const isoDate = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid date');
const phone = z.string().trim().regex(/^[+\d][\d\s-]{6,15}$/, 'Enter a valid phone number');

module.exports = { validate, z, objectId, isoDate, phone };
