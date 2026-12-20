import { requirePermission } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import { browseController } from '../../shared/school/school.controller.js';
import { query } from '../../shared/school/school.validation.js';
import { instructors, search } from './owner.controller.js';
import { ownerVehicles } from './owner.model.js';
import { ownerSearchQuery } from './owner.validation.js';

export function registerOwner({ router, searchLimiter }) {
  const requireOwner = (req, _res, next) => {
    next(req.membership.roles.has('owner') ? undefined : ApiError.forbidden());
  };
  router.get('/owner/search', requireOwner, requirePermission('school.manage'), searchLimiter, validate({ query: ownerSearchQuery }), search);
  router.get('/owner/instructors', requireOwner, requirePermission('school.manage'), validate({ query }), instructors);
  router.get('/owner/vehicles', requireOwner, requirePermission('fleet.manage'), validate({ query }), browseController(ownerVehicles));
}
