import { z } from 'zod';
import { date } from '../../shared/school/school.validation.js';

const reportDate = date.refine((value) => value >= '1000-01-01' && value <= '9999-12-30');
export const activityQuery = z.strictObject({ from: reportDate.optional(), to: reportDate.optional() });
