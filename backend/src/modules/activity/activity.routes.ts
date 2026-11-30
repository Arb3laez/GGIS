import { Router, type Response } from 'express';
import { clientActivitySchema, markReadSchema, todayIso, type AuthUser } from '@ggis/domain';
import { validate } from '../../lib/validate';
import type { QuotesService } from '../quotes/quotes.service';
import type { Actor, ActivityService } from './activity.service';

/** Quién hace la petición (lo pone el control de sesión; null si la API corre sin login, en pruebas). */
export function actorOf(res: Response): Actor {
  const user = res.locals.user as AuthUser | undefined;
  return user ? { id: user.id, name: user.name } : null;
}

const CLIENT_MESSAGES = {
  offer_email_opened: 'abrió el correo de la oferta para enviarla',
  dropbox_package: 'generó el paquete de la oferta para Dropbox',
} as const;

/** /api/notifications — lo que muestra la campana. */
export function notificationsRouter(
  activity: ActivityService,
  quotes: QuotesService,
  /** Hay correo de la empresa configurado (SMTP): la pestaña Correo muestra los envíos. */
  emailConnected: boolean,
): Router {
  const r = Router();

  r.get('/', (_req, res) => {
    res.json(activity.feed(actorOf(res), quotes.list(), todayIso(), emailConnected));
  });

  r.post('/read', (req, res) => {
    const body = validate(markReadSchema, req.body);
    const actor = actorOf(res);
    if (actor) activity.markRead(actor.id, 'all' in body ? 'all' : body.ids);
    res.status(204).end();
  });

  return r;
}

/** /api/quotes/:id/events — acciones que pasan en el navegador (abrir el correo, paquete Dropbox). */
export function quoteEventsRouter(activity: ActivityService, quotes: QuotesService): Router {
  const r = Router({ mergeParams: true });
  r.post('/', (req, res) => {
    const { type } = validate(clientActivitySchema, req.body);
    const quote = quotes.get((req.params as { id: string }).id);
    activity.recordQuote(type, CLIENT_MESSAGES[type], actorOf(res), quote);
    res.status(204).end();
  });
  return r;
}
