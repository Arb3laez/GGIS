import { Router } from 'express';
import type { Multer } from 'multer';
import { badRequest } from '../../lib/errors';
import { actorOf } from '../activity/activity.routes';
import type { ActivityService } from '../activity/activity.service';
import type { QuotesService } from '../quotes/quotes.service';
import type { AttachmentsService } from './attachments.service';

/** /api/quotes/:quoteId/attachments */
export function quoteAttachmentsRouter(
  attachments: AttachmentsService,
  upload: Multer,
  activity: ActivityService,
  quotes: QuotesService,
): Router {
  const r = Router({ mergeParams: true });

  r.get('/', (req, res) => {
    res.json(attachments.list((req.params as { quoteId: string }).quoteId));
  });

  r.post('/', upload.single('file'), (req, res) => {
    if (!req.file) throw badRequest('Falta el archivo (campo "file").');
    const quoteId = (req.params as { quoteId: string }).quoteId;
    const meta = attachments.add(quoteId, req.file.originalname, req.file.buffer);
    activity.recordQuote('attachment_added', `adjuntó «${meta.fileName}»`, actorOf(res), quotes.get(quoteId));
    res.status(201).json(meta);
  });

  return r;
}

/** /api/attachments/:id */
export function attachmentsRouter(
  attachments: AttachmentsService,
  activity: ActivityService,
  quotes: QuotesService,
): Router {
  const r = Router();

  r.get('/:id/file', (req, res) => {
    const { meta, filePath } = attachments.open(req.params.id);
    res
      .type(meta.mimeType)
      .setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(meta.fileName)}`)
      .sendFile(filePath);
  });

  r.delete('/:id', (req, res) => {
    const { meta } = attachments.open(req.params.id);
    attachments.remove(req.params.id);
    activity.recordQuote(
      'attachment_removed',
      `quitó el adjunto «${meta.fileName}»`,
      actorOf(res),
      quotes.get(meta.quoteId),
    );
    res.status(204).end();
  });

  return r;
}
