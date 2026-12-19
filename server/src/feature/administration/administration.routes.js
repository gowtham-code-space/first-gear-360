import {
  membershipCreateBody,
  membershipUpdateBody,
  learnerAccountBody,
  learnerParentGrantBody,
  notificationReadBody,
  notificationPreferenceBody,
  notificationPreviewBody,
} from './administration.validation.js';
import {
  usersResource,
  rolesResource,
  userRolesResource,
  permissionsResource,
  auditsResource,
  parentAccessResource,
  notificationsResource,
  notificationPreferencesResource,
} from './administration.model.js';
import * as controllers from './administration.controller.js';

const school = 'school.manage';

const all = ['school.manage', 'admissions.manage', 'calendar.manage', 'learning.record', 'learning.read_own',
  'learning.read_authorized', 'fleet.manage', 'finance.manage', 'finance.read_own', 'licence.manage', 'reports.read'];

export function registerAdministration({ browse, command }) {
  browse('/users', school, usersResource);
  browse('/roles', school, rolesResource);
  browse('/user-roles', school, userRolesResource);
  browse('/permissions', school, permissionsResource);
  browse('/audits', school, auditsResource);
  command('/users', school, membershipCreateBody, controllers.membershipCreate);
  command('/users/:id/membership', school, membershipUpdateBody, controllers.membershipUpdate);
  command('/learners/:id/account', school, learnerAccountBody, controllers.learnerAccount);
  browse('/parent-access', school, parentAccessResource);
  command('/learners/:id/parent-access', school, learnerParentGrantBody, controllers.learnerParentGrant);
  browse('/notifications', all, notificationsResource);
  browse('/notification-preferences', all, notificationPreferencesResource);
  command('/notifications/:id/read', all, notificationReadBody, controllers.notificationRead);
  command('/notification-preferences', all, notificationPreferenceBody, controllers.notificationPreference);
  command('/notifications/preview', school, notificationPreviewBody, controllers.notificationPreview);
}
