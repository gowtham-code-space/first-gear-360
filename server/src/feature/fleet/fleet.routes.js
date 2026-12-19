import {
  vehiclesCreateBody,
  vehiclesEditBody,
  vehicleDocumentBody,
  vehicleBreakdownBody,
  breakdownLessonReassignBody,
  breakdownResolveBody,
  maintenanceCreateBody,
  maintenanceStatusBody,
  vehicleUsageBody,
  trafficFinesCreateBody,
  trafficFineReviewBody,
} from './fleet.validation.js';
import {
  vehiclesResource,
  vehicleDocumentsResource,
  breakdownsResource,
  breakdownLessonsResource,
  maintenanceResource,
  vehicleUsageResource,
  trafficFinesResource,
} from './fleet.model.js';
import * as controllers from './fleet.controller.js';

const fleet = 'fleet.manage';

const calendar = 'calendar.manage';

export function registerFleet({ catalog, browse, command }) {
  catalog('/vehicles', fleet, vehiclesResource, {
    create: vehiclesCreateBody,
    edit: vehiclesEditBody,
    read: [fleet, calendar, 'licence.manage'],
  });
  browse('/vehicle-documents', fleet, vehicleDocumentsResource);
  command('/vehicles/:id/documents', fleet, vehicleDocumentBody, controllers.vehicleDocument);
  browse('/breakdowns', [fleet, calendar], breakdownsResource);
  browse('/breakdown-lessons', [fleet, calendar], breakdownLessonsResource);
  command('/vehicles/:id/breakdowns', fleet, vehicleBreakdownBody, controllers.vehicleBreakdown);
  command('/breakdown-lessons/:id/reassign', calendar, breakdownLessonReassignBody, controllers.breakdownLessonReassign);
  command('/breakdowns/:id/resolve', fleet, breakdownResolveBody, controllers.breakdownResolve);
  browse('/maintenance', fleet, maintenanceResource);
  command('/vehicles/:id/maintenance', fleet, maintenanceCreateBody, controllers.maintenanceCreate);
  command('/maintenance/:id/status', fleet, maintenanceStatusBody, controllers.maintenanceStatus);
  browse('/vehicle-usage', fleet, vehicleUsageResource);
  command('/vehicles/:id/usage', fleet, vehicleUsageBody, controllers.vehicleUsage);
  catalog('/traffic-fines', fleet, trafficFinesResource, { create: trafficFinesCreateBody });
  command('/traffic-fines/:id/review', fleet, trafficFineReviewBody, controllers.trafficFineReview);
}
