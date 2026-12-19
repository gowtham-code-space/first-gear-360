import { requirePermission } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { ApiError } from '../../utils/ApiError.js';
import { search } from './owner.controller.js';
import { ownerSearchQuery } from './owner.validation.js';

export function registerOwner({ router, searchLimiter }) {
  router.get('/owner/search', requirePermission('school.manage'), (req, _res, next) => {
    next(req.membership.roles.has('owner') ? undefined : ApiError.forbidden());
  }, searchLimiter, validate({ query: ownerSearchQuery }), search);
}
