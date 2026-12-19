import { z } from 'zod';

export const id = z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => BigInt(value) <= 9223372036854775807n);
export const params = z.object({ id });
export const text = (length) => z.string().trim().min(1).max(length);
export const money = z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/);
export const positiveMoney = money.refine((value) => Number(value) > 0);
export const date = z.iso.date();
export const datetime = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
export const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/)
  .transform((value) => value.length === 5 ? `${value}:00` : value);
export const smallInt = z.number().int().min(0).max(32767);
export const query = z.strictObject({
  q: z.string().trim().min(2).max(100).optional(),
  after: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export const patch = (shape) => z.strictObject(shape).partial().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one field',
});
