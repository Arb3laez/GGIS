import { Router } from 'express';
import { z } from 'zod';
import {
  businessUnitSchema,
  quoteDraftSchema,
  quoteStatusSchema,
  serviceTypeSchema,
  statusChangeSchema,
} from '@ggis/domain';
import { validate } from '../../lib/validate';
import { actorOf } from '../activity/activity.routes';
import type { ActivityService } from '../activity/activity.service';
import type { QuotesService } from './quotes.service';
import type { SettingsService } from '../settings/settings.service';
import { buildCostAnalysisWorkbook } from '../reports/cost-analysis';

const listQuery = z.object({
  status: quoteStatusSchema.optional(),
  businessUnit: businessUnitSchema.optional(),
  serviceType: serviceTypeSchema.optional(),
  q: z.string().max(100).optional(),
});

const updateBody = z.object({ version: z.number().int().min(1), quote: quoteDraftSchema });

export function quotesRouter(
  quotes: QuotesService,
  settings: SettingsService,
  activity: ActivityService,
): Router {
  const r = Router();

  r.get('/', (req, res) => {
    const q = validate(listQuery, req.query);
    res.json(
      quotes.list({
        status: q.status,
        businessUnit: q.businessUnit,
        serviceType: q.serviceType,
        search: q.q,
      }),
    );
  });

  r.post('/', (req, res) => {
    const draft = validate(quoteDraftSchema, req.body);
    const created = quotes.create(draft);
    activity.recordQuote('quote_created', 'creó la cotización', actorOf(res), created);
    res.status(201).json(created);
  });

  r.get('/:id', (req, res) => {
    res.json(quotes.get(req.params.id));
  });

  r.put('/:id', (req, res) => {
    const body = validate(updateBody, req.body);
    const before = quotes.get(req.params.id);
    const after = quotes.update(req.params.id, body.quote, body.version);
    activity.recordChanges(before, after, actorOf(res));
    res.json(after);
  });

  r.patch('/:id/status', (req, res) => {
    const change = validate(statusChangeSchema, req.body);
    const before = quotes.get(req.params.id);
    const after = quotes.changeStatus(req.params.id, change);
    activity.recordChanges(before, after, actorOf(res));
    res.json(after);
  });

  r.post('/:id/duplicate', (req, res) => {
    const source = quotes.get(req.params.id);
    const copy = quotes.duplicate(req.params.id);
    activity.recordQuote(
      'quote_duplicated',
      `duplicó la ${source.number} como esta cotización`,
      actorOf(res),
      copy,
    );
    res.status(201).json(copy);
  });

  r.post('/:id/supersede', (req, res) => {
    const old = quotes.get(req.params.id);
    const next = quotes.supersede(req.params.id);
    activity.recordQuote(
      'quote_superseded',
      `sustituyó la ${old.number} con esta cotización`,
      actorOf(res),
      next,
    );
    res.status(201).json(next);
  });

  r.delete('/:id', (req, res) => {
    const gone = quotes.get(req.params.id);
    quotes.remove(req.params.id);
    activity.recordQuote('quote_deleted', 'eliminó la cotización', actorOf(res), gone);
    res.status(204).end();
  });

  r.get('/:id/cost-analysis.xlsx', (req, res) => {
    const quote = quotes.get(req.params.id);
    const { buffer, fileName } = buildCostAnalysisWorkbook(quote, settings.getCompanyProfile());
    res
      .setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`)
      .send(buffer);
  });

  return r;
}
