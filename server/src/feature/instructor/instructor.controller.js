import { createHash } from 'node:crypto';
import { prisma } from '../../config/prisma.js';
import { runCommand } from '../../shared/school/school.commands.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendSuccess } from '../../utils/response.js';
import { instructorContext, attachReportFile } from './instructor.service.js';
import { reportFile, workspace } from './instructor.model.js';

export async function requireInstructor(req, res, next) {
  req.membership = await instructorContext(req.membership);
  res.set('Cache-Control', 'private, no-store');
  next();
}

export async function getWorkspace(req, res) {
  sendSuccess(res, { data: await workspace(prisma, req.membership) });
}

export async function upload(req, res) {
  const { params, query, body } = req.validated;
  const actor = req.membership;
  const mediaType = req.get('Content-Type').split(';')[0].toLowerCase();
  const checksum = createHash('sha256').update(body).digest('hex');
  const data = await runCommand(actor, 'instructor-report-file', req.get('Idempotency-Key'),
    { params, query, mediaType, checksum },
    (db) => attachReportFile(db, actor, BigInt(params.id), query.file_name, mediaType, body));
  sendSuccess(res, { statusCode: 201, data });
}

export async function download(req, res) {
  const file = await reportFile(prisma, req.membership, BigInt(req.validated.params.id));
  if (!file) throw ApiError.notFound('Report attachment not found');
  res.attachment(file.file_name).type(file.media_type).send(Buffer.from(file.content));
}
