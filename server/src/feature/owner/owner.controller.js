import { sendSuccess } from '../../utils/response.js';
import { searchOwnerRecords } from './owner.service.js';

export async function search(req, res) {
  sendSuccess(res, { data: await searchOwnerRecords(req.membership, req.validated.query.q) });
}
