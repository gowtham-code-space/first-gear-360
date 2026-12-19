import { createHash } from 'node:crypto';
import { one, sql, transaction } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';

export function runCommand(actor, name, key, input, task) {
  if (typeof key !== 'string' || !/^[A-Za-z0-9_.:-]{1,100}$/.test(key)) {
    throw ApiError.badRequest('An Idempotency-Key header is required');
  }
  const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return transaction(async (db) => {
    await db.$executeRaw(sql`INSERT INTO command_receipts (tenant_id, user_id, command_name, request_key, request_hash)
      VALUES (${actor.tenantId}, ${actor.userId}, ${name}, ${key}, ${hash})
      ON DUPLICATE KEY UPDATE request_key = request_key`);
    const receipt = await one(db, sql`SELECT request_hash, response_json FROM command_receipts
      WHERE tenant_id = ${actor.tenantId} AND user_id = ${actor.userId} AND command_name = ${name}
      AND request_key = ${key} FOR UPDATE`);
    if (receipt.request_hash !== hash) throw ApiError.conflict('This request key has already been used with different data');
    if (receipt.response_json != null) {
      return typeof receipt.response_json === 'string' ? JSON.parse(receipt.response_json) : receipt.response_json;
    }
    const result = await task(db);
    const payload = JSON.stringify(result, (_key, value) => typeof value === 'bigint' ? value.toString() : value);
    await db.$executeRaw(sql`UPDATE command_receipts SET response_json = ${payload}
      WHERE tenant_id = ${actor.tenantId} AND user_id = ${actor.userId} AND command_name = ${name} AND request_key = ${key}`);
    return JSON.parse(payload);
  });
}
