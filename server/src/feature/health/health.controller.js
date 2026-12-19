import { sendSuccess } from '../../utils/response.js';
import { healthService } from './health.service.js';
import { livenessSchema, readinessSchema } from './health.validation.js';

export const healthController = {
  liveness(_req, res) {
    const payload = livenessSchema.parse(healthService.getLiveness());
    return sendSuccess(res, {
      message: 'Service is healthy',
      data: payload,
    });
  },

  async readiness(_req, res) {
    const report = readinessSchema.parse(await healthService.getReadiness());
    if (!report.ready) {
      return res.status(503).json({
        success: false,
        message: 'Service dependencies are not ready',
        data: report,
      });
    }

    return sendSuccess(res, {
      message: 'Service is ready',
      data: report,
    });
  },
};
