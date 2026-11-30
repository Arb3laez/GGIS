import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addDaysIso,
  blankItem,
  createEmptyDraft,
  todayIso,
  type NotificationsFeed,
  type Quote,
} from '@ggis/domain';
import { createApp } from '../../app';
import { loadConfig } from '../../config';
import { openDatabase, type Database } from '../../db/database';
import { createLogger } from '../../lib/logger';
import { AuthService } from '../auth/auth.service';

// Usuarios ficticios solo para pruebas.
const ADMIN = { email: 'admin.prueba@ejemplo.com', password: 'clave-admin-prueba' };
const OTHER = { email: 'comercial.prueba@ejemplo.com', password: 'clave-comercial-prueba' };

let tmp: string;
let db: Database;
let app: ReturnType<typeof createApp>;
let admin: string[];
let other: string[];

async function login(u: { email: string; password: string }) {
  const res = await request(app).post('/api/auth/login').send(u).expect(200);
  return res.headers['set-cookie'] as unknown as string[];
}

function draft(client = 'Cliente Ejemplo S.A.S.') {
  const d = createEmptyDraft();
  d.client.name = client;
  d.items = [{ ...blankItem('Detector de humo', 'UN'), quantity: 2, unitPrice: 100_000 }];
  return d;
}

const feed = async (cookie: string[]) =>
  (await request(app).get('/api/notifications').set('Cookie', cookie).expect(200)).body as NotificationsFeed;

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ggis-activity-'));
  db = openDatabase(':memory:');
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: tmp,
    LOG_LEVEL: 'silent',
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.password,
  });
  app = createApp({ config, db, log: createLogger('silent', false) });
  new AuthService(db, 12).createUser({ ...OTHER, name: 'Comercial Prueba', role: 'comercial' });
  admin = await login(ADMIN);
  other = await login(OTHER);
});

afterEach(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('historial de la campana', () => {
  it('registra quién creó y cambió la cotización, con mensajes claros', async () => {
    const created = (await request(app).post('/api/quotes').set('Cookie', admin).send(draft()).expect(201))
      .body as Quote;
    const next = { ...created, status: 'negotiating' as const, nextFollowUp: '2026-12-15' };
    next.followUp = { ...next.followUp, sendStatus: 'outlook' };
    await request(app)
      .put(`/api/quotes/${created.id}`)
      .set('Cookie', admin)
      .send({ version: created.version, quote: next })
      .expect(200);

    const f = await feed(other);
    const messages = f.activity.map((a) => `${a.actorName}: ${a.message}`);
    expect(messages).toContain('admin.prueba: creó la cotización');
    expect(messages).toContain('admin.prueba: cambió el estado de «Enviada» a «En negociación»');
    expect(messages).toContain('admin.prueba: marcó la oferta como «Enviada por Outlook»');
    expect(messages).toContain('admin.prueba: programó el seguimiento para el 15/12/2026');
    expect(f.activity.every((a) => a.quoteNumber === created.number)).toBe(true);
    expect(f.activity.every((a) => a.clientName === 'Cliente Ejemplo S.A.S.')).toBe(true);
  });

  it('ediciones seguidas de la misma persona se agrupan en un solo evento', async () => {
    let q = (await request(app).post('/api/quotes').set('Cookie', admin).send(draft()).expect(201))
      .body as Quote;
    for (const qty of [3, 4, 5]) {
      const edited = { ...q, items: q.items.map((i) => ({ ...i, quantity: qty })) };
      q = (
        await request(app)
          .put(`/api/quotes/${q.id}`)
          .set('Cookie', admin)
          .send({ version: q.version, quote: edited })
          .expect(200)
      ).body as Quote;
    }
    const edits = (await feed(other)).activity.filter((a) => a.type === 'quote_edited');
    expect(edits).toHaveLength(1);
  });

  it('las acciones propias no son novedad; las de otros sí, hasta marcarlas como vistas', async () => {
    await request(app).post('/api/quotes').set('Cookie', admin).send(draft()).expect(201);
    const mine = await feed(admin);
    expect(mine.activity[0]!.read).toBe(true);
    expect(mine.badge).toBe(0);

    const theirs = await feed(other);
    expect(theirs.activity[0]!.read).toBe(false);
    expect(theirs.badge).toBe(1);

    await request(app).post('/api/notifications/read').set('Cookie', other).send({ all: true }).expect(204);
    const after = await feed(other);
    expect(after.badge).toBe(0);
    expect(after.activity.every((a) => a.read)).toBe(true);
  });

  it('muestra los seguimientos vencidos y los próximos, y los vencidos cuentan en la campana', async () => {
    const today = todayIso();
    const mk = async (client: string, nextFollowUp: string) => {
      const q = (await request(app).post('/api/quotes').set('Cookie', admin).send(draft(client)).expect(201))
        .body as Quote;
      await request(app)
        .put(`/api/quotes/${q.id}`)
        .set('Cookie', admin)
        .send({ version: q.version, quote: { ...q, status: 'sent', nextFollowUp } })
        .expect(200);
    };
    await mk('Cliente Vencido', addDaysIso(today, -2));
    await mk('Cliente Próximo', addDaysIso(today, 3));
    await mk('Cliente Lejano', addDaysIso(today, 30));
    await request(app).post('/api/notifications/read').set('Cookie', admin).send({ all: true }).expect(204);

    const f = await feed(admin);
    expect(f.followUps.map((x) => [x.clientName, x.overdue])).toEqual([
      ['Cliente Vencido', true],
      ['Cliente Próximo', false],
    ]);
    expect(f.badge).toBe(1);
    expect(f.emailConnected).toBe(false);
  });

  it('registra adjuntos, eliminación y lo que avisa la web (correo, Dropbox)', async () => {
    const q = (await request(app).post('/api/quotes').set('Cookie', admin).send(draft()).expect(201))
      .body as Quote;
    const att = await request(app)
      .post(`/api/quotes/${q.id}/attachments`)
      .set('Cookie', admin)
      .attach('file', Buffer.from('%PDF-1.4\n%prueba\n'), 'oferta.pdf')
      .expect(201);
    await request(app).delete(`/api/attachments/${att.body.id}`).set('Cookie', admin).expect(204);
    await request(app)
      .post(`/api/quotes/${q.id}/events`)
      .set('Cookie', admin)
      .send({ type: 'offer_email_opened' })
      .expect(204);
    await request(app)
      .post(`/api/quotes/${q.id}/events`)
      .set('Cookie', admin)
      .send({ type: 'quote_deleted' })
      .expect(422);
    await request(app).delete(`/api/quotes/${q.id}`).set('Cookie', admin).expect(204);

    const messages = (await feed(other)).activity.map((a) => a.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        'adjuntó «oferta.pdf»',
        'quitó el adjunto «oferta.pdf»',
        'abrió el correo de la oferta para enviarla',
        'eliminó la cotización',
      ]),
    );
  });

  it('sin sesión no se puede ver el historial', async () => {
    await request(app).get('/api/notifications').expect(401);
  });
});
