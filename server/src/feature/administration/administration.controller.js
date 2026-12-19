import * as service from './administration.service.js';
import { commandController } from '../../shared/school/school.controller.js';

export const membershipCreate = commandController('membership-create', service.membershipCreate, 201);
export const membershipUpdate = commandController('membership-update', service.membershipUpdate);
export const learnerAccount = commandController('learner-account', service.learnerAccount);
export const learnerParentGrant = commandController('learner-parent-grant', service.learnerParentGrant);
export const notificationRead = commandController('notification-read', service.notificationRead);
export const notificationPreference = commandController('notification-preference', service.notificationPreference);
export const notificationPreview = commandController('notification-preview', service.notificationPreview, 201);
