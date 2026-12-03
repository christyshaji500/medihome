/**
 * Builds an OpenAPI 3 document from the gateway route table, served at /api/docs (Swagger UI).
 * The table is the single source of truth, so the docs can never drift from the real routes.
 */
const TAGS = {
  auth: 'Authentication & accounts', hospital: 'Departments, doctors, schedules, leave', patient: 'Patients & appointments',
  clinical: 'Prescriptions & lab', pharmacy: 'Pharmacy & purchasing', billing: 'Billing, payments & insurance',
  notification: 'Notifications & messages', caregiver: 'Home caregiver module', ipd: 'Inpatients (IPD)',
  document: 'Files, PDFs & verification', ai: 'AI assistance', audit: 'Audit log',
};

function buildOpenApi(routes) {
  const paths = {};
  for (const [method, publicPath, service, servicePath, roles, perm] of routes) {
    const path = publicPath.replace(/:(\w+)/g, '{$1}').replace('/*', '/{path}');
    const params = [...publicPath.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
    if (publicPath.endsWith('*')) params.push({ name: 'path', in: 'path', required: true, schema: { type: 'string' }, description: `Forwarded to ${service}-service` });
    const methods = method === 'all' ? ['get', 'post', 'patch', 'put', 'delete'] : [method];
    paths[path] = paths[path] || {};
    for (const m of methods) {
      paths[path][m] = {
        tags: [TAGS[service] || service],
        summary: `${service}-service ${servicePath}`,
        description: roles === null ? 'Public' : `Roles: ${roles.length ? roles.join(', ') : 'any signed-in user'}${perm ? ` · permission: ${perm}` : ''}`,
        security: roles === null ? [] : [{ bearer: [] }],
        parameters: params,
        ...(['post', 'patch', 'put'].includes(m) ? { requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } } : {}),
        responses: { 200: { description: 'OK — { status, message, data }' }, 400: { description: 'Validation error' }, 401: { description: 'Not signed in / token expired' }, 403: { description: 'Not allowed' } },
      };
    }
  }
  return {
    openapi: '3.0.3',
    info: { title: 'Medihome API', version: '2.0.0', description: 'All requests go through the API gateway. Send the access token as `Authorization: Bearer <token>`. Responses use the envelope `{ status, message, data }`.' },
    servers: [{ url: '/' }],
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
}

module.exports = { buildOpenApi };
