import { Router } from 'express';
import { todayIso } from '@ggis/domain';
import type { Multer } from 'multer';
import { badRequest } from '../../lib/errors';
import { actorOf } from '../activity/activity.routes';
import type { ActivityService } from '../activity/activity.service';
import type { BackupService } from './backup.service';

export function backupRouter(backup: BackupService, upload: Multer, activity: ActivityService): Router {
  const r = Router();

  r.get('/export', (_req, res) => {
    const fileName = `cotizaciones-ggis-${todayIso()}.json`;
    res
      .setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
      .type('application/json')
      .send(JSON.stringify(backup.export(), null, 2));
  });

  r.post('/import', upload.single('file'), (req, res) => {
    if (!req.file) throw badRequest('Falta el archivo de respaldo (campo "file").');
    const result = backup.import(req.file.buffer);
    activity.record(
      'backup_imported',
      `importó un respaldo: ${result.imported} cotización(es) nueva(s)${result.updated ? `, ${result.updated} actualizada(s)` : ''}`,
      actorOf(res),
    );
    res.json(result);
  });

  return r;
}
