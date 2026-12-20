import { getFrontDesk } from '../feature/receptionist/workspace.js';
import { instructorRouter } from '../feature/instructor/instructor.routes.js';
import { Router } from 'express';
import { env } from '../config/env.js';
import { registerAdministration } from '../feature/administration/administration.routes.js';
import { registerAdmissions } from '../feature/admissions/admissions.routes.js';
import { registerDocuments } from '../feature/documents/documents.routes.js';
import { registerFinance } from '../feature/finance/finance.routes.js';
import { registerFleet } from '../feature/fleet/fleet.routes.js';
import { registerLearner } from '../feature/learner/learner.routes.js';
import { registerLearning } from '../feature/learning/learning.routes.js';
import { registerLicensing } from '../feature/licensing/licensing.routes.js';
import { registerOwner } from '../feature/owner/owner.routes.js';
import { registerReporting } from '../feature/reporting/reporting.routes.js';
import { registerScheduling } from '../feature/scheduling/scheduling.routes.js';
import { authenticate } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { loadMembership, requirePermission } from '../middleware/membership.js';
import { validate } from '../middleware/validate.js';
import { browseController, createController, editController } from '../shared/school/school.controller.js';
import { params, query } from '../shared/school/school.validation.js';

export function createSchoolApiRouter() {
  const router = Router();
  const searchLimiter = createRateLimiter({
    max: env.SEARCH_RATE_LIMIT_MAX,
    keyGenerator: (req) => String(req.membership.userId),
  });
  const limitSearch = (req, res, next) => Object.hasOwn(req.query, 'q') ? searchLimiter(req, res, next) : next();
  const browse = (path, permission, resource) => {
    router.get(path, requirePermission(...[].concat(permission)), limitSearch, validate({ query }), browseController(resource));
  };
  const catalog = (path, permission, resource, { create, edit, read = permission }) => {
    browse(path, read, resource);
    if (create) router.post(path, requirePermission(permission), validate({ body: create }), createController(resource));
    if (edit) router.patch(`${path}/:id`, requirePermission(permission), validate({ params, body: edit }), editController(resource));
  };
  const command = (path, permission, schema, controller) => {
    router.post(path, requirePermission(...[].concat(permission)),
      validate({ ...(path.includes('/:id') && { params }), body: schema }), controller);
  };

  router.use(authenticate, loadMembership);
  router.use('/instructor', instructorRouter());
  router.get('/receptionist/workspace', getFrontDesk);
  const api = { router, browse, catalog, command, searchLimiter };
  registerAdministration(api);
  registerAdmissions(api);
  registerDocuments(api);
  registerFinance(api);
  registerFleet(api);
  registerLearner(api);
  registerLearning(api);
  registerLicensing(api);
  registerOwner(api);
  registerReporting(api);
  registerScheduling(api);
  return router;
}
