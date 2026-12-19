import { z } from 'zod';
import { id, text } from '../../shared/school/school.validation.js';

const memberRoles = ['owner', 'receptionist', 'learner', 'instructor', 'parent', 'fleet_manager', 'accountant'];

const roles = z.array(z.enum(memberRoles)).min(1).max(memberRoles.length)
  .refine((codes) => new Set(codes).size === codes.length);

const channels = z.enum(['in_app', 'sms', 'whatsapp', 'email']);

export const membershipCreateBody = z.strictObject({
  full_name: text(150), email: z.email().max(254).transform((email) => email.toLowerCase()),
  phone: text(25).optional(), roles, is_active: z.boolean().default(true),
});

export const membershipUpdateBody = z.strictObject({
  roles, is_active: z.boolean(),
});

export const learnerAccountBody = z.strictObject({ user_id: id });

export const learnerParentGrantBody = z.strictObject({
  parent_user_id: id, can_view_progress: z.boolean().default(true), can_view_fees: z.boolean().default(false),
  revoked: z.boolean().default(false),
});

export const notificationReadBody = z.strictObject({});

export const notificationPreferenceBody = z.strictObject({
  category: z.enum(['lesson_reminder', 'fee_reminder', 'licence_expiry', 'vehicle_expiry']), channel: channels, enabled: z.boolean(),
});

export const notificationPreviewBody = z.strictObject({});
