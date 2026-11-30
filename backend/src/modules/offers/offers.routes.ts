import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import type { Multer } from 'multer';
import { z } from 'zod';
import type { Quote } from '@ggis/domain';
import { AppError, badRequest, unavailable } from '../../lib/errors';
import { validate } from '../../lib/validate';
import { actorOf } from '../activity/activity.routes';
import type { ActivityService } from '../activity/activity.service';
import type { QuotesService } from '../quotes/quotes.service';
import { buildCostAnalysisWorkbook } from '../reports/cost-analysis';
import type { SettingsService } from '../settings/settings.service';
import { MailError, type Mailer } from './mailer';
import { folderName, type OfferFolder } from './offer-folder';

const emailList = z
  .string()
  .max(1000)
  .default('')
  .transform((s) =>
    s
      .split(/[,;\s]+/)
      .map((e) => e.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().email('Hay un correo con formato inválido.')).max(10));

const emailFields = z.object({
  to: emailList.refine((l) => l.length > 0, 'Falta el correo del destinatario.'),
  cc: emailList,
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(20_000),
});

interface OffersDeps {
  quotes: QuotesService;
  settings: SettingsService;
  mailer: Mailer;
  folder: OfferFolder;
  upload: Multer;
  /** Historial de la campana (opcional: en pruebas puede no estar). */
  activity?: ActivityService;
}

/** Envío de la oferta por correo y guardado en la carpeta de Dropbox. */
export function offersRouter({ quotes, settings, mailer, folder, upload, activity }: OffersDeps): Router {
  const r = Router();

  // Evita envíos en ráfaga (un error en la pantalla no debe mandar diez correos al cliente).
  const sendLimiter = rateLimit({
    windowMs: 60_000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Demasiados envíos seguidos. Espera un minuto.' } },
  });

  r.get('/capabilities', (_req, res) => {
    res.json({ email: mailer.enabled, from: mailer.from, folder: folder.enabled });
  });

  /** PDF de la oferta (generado en el navegador) que llega en el campo "file". */
  function offerPdf(file: Express.Multer.File | undefined): Buffer {
    if (!file) throw badRequest('Falta el PDF de la oferta (campo "file").');
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-')
      throw badRequest('El archivo no es un PDF.');
    return file.buffer;
  }

  const baseName = (q: Quote) => `Propuesta ${q.number} - ${folderName(q.client.name || 'Cliente', 60)}`;

  /** Guarda la oferta y el análisis de costos (este último nunca se envía al cliente). */
  function saveFiles(quote: Quote, pdf: Buffer) {
    const analysis = buildCostAnalysisWorkbook(quote, settings.getCompanyProfile());
    return folder.save(quote, [
      { name: `${baseName(quote)}.pdf`, content: pdf },
      { name: `${baseName(quote)} - análisis de costos.xlsx`, content: analysis.buffer },
    ]);
  }

  r.post('/:quoteId/save', upload.single('file'), async (req, res) => {
    if (!folder.enabled) throw unavailable('La carpeta de Dropbox no está configurada (OFFERS_DIR).');
    const quote = quotes.get(String(req.params.quoteId));
    const saved = await saveFiles(quote, offerPdf(req.file));
    activity?.recordQuote('offer_saved', 'guardó la oferta en la carpeta de Dropbox', actorOf(res), quote);
    res.json(saved);
  });

  r.post('/:quoteId/email', sendLimiter, upload.single('file'), async (req, res) => {
    if (!mailer.enabled) throw unavailable('El envío de correos no está configurado (SMTP).');
    const quote = quotes.get(String(req.params.quoteId));
    const pdf = offerPdf(req.file);
    const fields = validate(emailFields, req.body ?? {});
    try {
      const { messageId } = await mailer.send({
        to: fields.to,
        cc: fields.cc,
        subject: fields.subject,
        text: fields.body,
        attachments: [{ filename: `${baseName(quote)}.pdf`, content: pdf, contentType: 'application/pdf' }],
      });
      // El seguimiento queda marcado como enviado.
      const { id: _id, number: _n, version, createdAt: _c, updatedAt: _u, ...draft } = quote;
      quotes.update(quote.id, { ...draft, followUp: { ...draft.followUp, sendStatus: 'sent' } }, version);
      // Queda en el historial de la campana (pestaña Correo).
      activity?.recordQuote(
        'offer_email_sent',
        `envió la oferta por correo a ${fields.to.join(', ')}${fields.cc.length ? ` (copia: ${fields.cc.join(', ')})` : ''}`,
        actorOf(res),
        quote,
      );
      // Lo que se envió también queda en Dropbox, si está configurado.
      const saved = folder.enabled ? await saveFiles(quote, pdf).catch(() => null) : null;
      res.json({ messageId, to: fields.to, saved });
    } catch (err) {
      if (err instanceof MailError) throw new AppError(502, 'mail_failed', err.message);
      throw err;
    }
  });

  return r;
}
