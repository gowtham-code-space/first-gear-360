import { sendSuccess } from '../../utils/response.js';
import { getOwnerInstructors, searchOwnerRecords } from './owner.service.js';

export async function instructors(req, res) {
  sendSuccess(res, { data: await getOwnerInstructors(req.membership, req.validated.query) });
}

export async function search(req, res) {
  sendSuccess(res, { data: await searchOwnerRecords(req.membership, req.validated.query.q) });
}
