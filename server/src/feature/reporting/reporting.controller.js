import { sendSuccess } from '../../utils/response.js';
import { getDashboardOverview, getReportActivity } from './reporting.service.js';

export async function dashboardOverview(req, res) {
  sendSuccess(res, { data: await getDashboardOverview(req.membership) });
}

export async function reportActivity(req, res) {
  sendSuccess(res, { data: await getReportActivity(req.membership, req.validated.query) });
}
