import { Router } from 'express';
import type { ExchangeRateService } from './exchange-rate.service';

export function exchangeRateRouter(service: ExchangeRateService): Router {
  const r = Router();
  // ?date=AAAA-MM-DD → TRM oficial vigente ese día; sin fecha → la del día.
  r.get('/', async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    res.json(date ? await service.onDate(date) : await service.current());
  });
  return r;
}
