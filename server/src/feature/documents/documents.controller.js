import { createHash } from 'node:crypto';
import { runCommand } from '../../shared/school/school.commands.js';
import { sendSuccess } from '../../utils/response.js';
import { getLearnerFile, getVehicleFile, uploadLearnerFile, uploadVehicleFile } from './documents.service.js';

function upload(name, saveFile) {
  return async (req, res) => {
    const { params, query, body } = req.validated;
    const actor = req.membership;
    const mediaType = req.get('Content-Type').split(';', 1)[0].trim().toLowerCase();
    const checksum = createHash('sha256').update(body).digest('hex');
    const data = await runCommand(actor, name, req.get('Idempotency-Key'), { id: params.id, query, mediaType, checksum },
      (db) => saveFile(db, actor, BigInt(params.id), query, mediaType, body));
    sendSuccess(res, { statusCode: 201, data });
  };
}

function download(loadFile) {
  return async (req, res) => {
    const file = await loadFile(req.membership, BigInt(req.validated.params.id));
    res.set('Cache-Control', 'private, no-store');
    res.attachment(file.file_name);
    res.type(file.media_type);
    res.send(Buffer.from(file.content));
  };
}

export const uploadLearnerDocument = upload('learner-document-upload', uploadLearnerFile);
export const uploadVehicleDocument = upload('vehicle-document-upload', uploadVehicleFile);
export const downloadLearnerDocument = download(getLearnerFile);
export const downloadVehicleDocument = download(getVehicleFile);
