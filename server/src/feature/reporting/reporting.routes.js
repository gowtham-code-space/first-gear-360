import { requirePermission } from '../../middleware/membership.js';
import { validate } from '../../middleware/validate.js';
import { dashboardOverview, reportActivity } from './reporting.controller.js';
import { activityQuery } from './reporting.validation.js';

export function registerReporting({ router, searchLimiter }) {
  router.get('/dashboard/overview', searchLimiter, dashboardOverview);
  router.get('/reports/activity', requirePermission('reports.read'), searchLimiter,
    validate({ query: activityQuery }), reportActivity);
}
