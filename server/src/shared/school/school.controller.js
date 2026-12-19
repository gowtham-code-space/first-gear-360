import { sendSuccess } from '../../utils/response.js';
import { runCommand } from './school.commands.js';
import { createRecord, editRecord, listRecords } from './school.service.js';

export function browseController(resource) {
  return async (req, res) => {
    const data = await listRecords(resource, req.membership, req.validated.query);
    sendSuccess(res, { data });
  };
}

export function createController(resource) {
  return async (req, res) => {
    const data = await createRecord(resource, req.membership, req.validated.body);
    sendSuccess(res, { statusCode: 201, data });
  };
}

export function editController(resource) {
  return async (req, res) => {
    const data = await editRecord(resource, req.membership, req.validated.params.id, req.validated.body);
    sendSuccess(res, { data });
  };
}

export function commandController(name, task, statusCode = 200) {
  return async (req, res) => {
    const actor = req.membership;
    const input = { id: req.validated.params?.id, body: req.validated.body };
    const data = await runCommand(actor, name, req.get('Idempotency-Key'), input,
      (db) => task(db, actor, input.body, input.id && BigInt(input.id)));
    sendSuccess(res, { statusCode, data });
  };
}
