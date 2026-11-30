import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { blankItem, createEmptyDraft, type Quote, type QuoteDraft } from '@ggis/domain';
import { createApp } from './app';
import { loadConfig } from './config';
import { openDatabase, type Database } from './db/database';
import { createLogger } from './lib/logger';
import type { AiExtractor } from './modules/imports/ai-extractor';
import { ResearchError, type ClientResearcher } from './modules/research/client-researcher';
import { WebFetcher } from './modules/research/web-photos';
import { MailError, type Mailer, type OfferEmail } from './modules/offers/mailer';

let tmp: string;
let db: Database;
let app: ReturnType<typeof createApp>;

const fakeAi: AiExtractor = {
  enabled: true,
  extract: async () => [
    { description: 'Detector de humo', unit: 'UN', quantity: 12, currency: 'COP', unitPrice: 95_000 },
  ],
};

/** Web simulada para las fotos reales: una página ficticia con su foto destacada. */
const fakeWeb = new WebFetcher(
  (async (input: string | URL | Request) =>
    String(input).endsWith('.jpg')
      ? new Response(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40 * 1024, 1)]))
      : new Response('<meta property="og:image" content="/fachada.jpg">', {
          headers: { 'content-type': 'text/html' },
        })) as typeof fetch,
  async () => ['93.184.216.34'],
);

/** Investigador simulado: no llama a la API real (datos ficticios). */
const fakeResearcher: ClientResearcher = {
  enabled: true,
  research: async (req) => {
    if (req.clientName === 'Falla Demo')
      throw new ResearchError('No hay conexión con el servicio de IA.', true);
    return {
      summary: `${req.clientName} es una empresa ficticia de comercio.`,
      sector: 'Comercio',
      location: 'Calle 1 # 2-3, Barranquilla',
      address: 'Calle 1 # 2-3',
      projectSite: 'Sede principal, Barranquilla',
      facilities: [
        { name: 'Sede principal', city: 'Barranquilla', address: 'Calle 1 # 2-3', kind: 'retail' },
      ],
      project: 'Antihurto para la sede principal.',
      risks: ['Hurto en piso de venta'],
      proposalText: 'Entendemos que su operación de venta necesita control de pérdidas.',
      imageTheme: 'retail',
      sources: [{ title: 'Sitio demo', url: 'https://example.com' }],
      imagePrompts: { need: 'Retail store interior', solution: 'Anti-theft gates at a store entrance' },
      images: { need: null, solution: null },
      photos: [],
      uploads: [],
      mapImage: null,
    };
  },
  // JPG mínimo (solo la firma) para probar que se guarda como adjunto.
  generateImage: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]),
};

const fakeFetch = (async (url: string | URL | Request) => {
  if (String(url).includes('datos.gov.co')) {
    return new Response(JSON.stringify([{ valor: '4012.55', vigenciadesde: '2026-10-08T00:00:00.000' }]));
  }
  return new Response('fail', { status: 500 });
}) as typeof fetch;

function sampleDraft(): QuoteDraft {
  const d = createEmptyDraft(new Date('2026-10-01'));
  d.client.name = 'Cliente de prueba';
  d.client.project = 'CCTV bodega';
  d.businessUnit = 'cctv';
  d.items = [{ ...blankItem('Cámara bala IP', 'UN'), quantity: 4, unitPrice: 183_200 }];
  return d;
}

const PDF_BYTES = Buffer.from('%PDF-1.4\n%fake\n');

/** Correos que "envió" el servidor de correo simulado. */
let sentMail: OfferEmail[];
const fakeMailer: Mailer = {
  enabled: true,
  from: 'cotizaciones@example.com',
  send: async (email) => {
    if (email.to.includes('rebota@example.com')) throw new MailError('Rechazado por el servidor.');
    sentMail.push(email);
    return { messageId: '<prueba@example.com>' };
  },
};

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ggis-test-'));
  sentMail = [];
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: tmp,
    LOG_LEVEL: 'silent',
    OFFERS_DIR: path.join(tmp, 'ofertas'),
  });
  db = openDatabase(':memory:');
  app = createApp({
    config,
    db,
    log: createLogger('silent', false),
    fetchFn: fakeFetch,
    aiExtractor: fakeAi,
    researcher: fakeResearcher,
    webFetcher: fakeWeb,
    mailer: fakeMailer,
    // Estas pruebas cubren los módulos; el acceso con sesión se prueba en auth.test.ts.
    requireLogin: false,
  });
});

afterEach(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function createQuote(draft = sampleDraft()): Promise<Quote> {
  const res = await request(app).post('/api/quotes').send(draft).expect(201);
  return res.body as Quote;
}

describe('cotizaciones', () => {
  it('asigna consecutivos en el servidor y calcula el resumen', async () => {
    const a = await createQuote();
    const b = await createQuote();
    expect(a.number).toBe('OT-0001');
    expect(b.number).toBe('OT-0002');

    const list = await request(app).get('/api/quotes').expect(200);
    expect(list.body).toHaveLength(2);
    expect(list.body[0].total).toBeGreaterThan(0);
    expect(list.body[0].clientName).toBe('Cliente de prueba');
  });

  it('rechaza datos inválidos con 422 y el detalle', async () => {
    const bad = { ...sampleDraft(), validDays: 0 };
    const res = await request(app).post('/api/quotes').send(bad).expect(422);
    expect(res.body.error.code).toBe('validation_error');
    expect(res.body.error.details[0].path).toBe('validDays');
  });

  it('control de concurrencia: guardar con una versión vieja da 409', async () => {
    const q = await createQuote();
    const { id, number: _n, version, createdAt: _c, updatedAt: _u, ...draft } = q;
    await request(app).put(`/api/quotes/${id}`).send({ version, quote: draft }).expect(200);
    const stale = await request(app).put(`/api/quotes/${id}`).send({ version, quote: draft }).expect(409);
    expect(stale.body.error.code).toBe('conflict');
  });

  it('cambia el estado y limpia el motivo de pérdida si no está perdida', async () => {
    const q = await createQuote();
    const lost = await request(app)
      .patch(`/api/quotes/${q.id}/status`)
      .send({ status: 'lost', lossReason: 'price' })
      .expect(200);
    expect(lost.body.lossReason).toBe('price');
    const won = await request(app).patch(`/api/quotes/${q.id}/status`).send({ status: 'won' }).expect(200);
    expect(won.body.lossReason).toBeNull();
  });

  it('listado tipo CRM: contacto, teléfono y etapa del seguimiento con su fecha', async () => {
    const draft = sampleDraft();
    draft.client = { ...draft.client, contact: 'Contacto Demo', phone: '300 000 0000' };
    const created = await request(app).post('/api/quotes').send(draft).expect(201);
    expect(created.body.stage).toBeNull();

    const replied = await request(app)
      .patch(`/api/quotes/${created.body.id}/status`)
      .send({ status: 'negotiating', stage: '  Llamar el lunes  ' })
      .expect(200);
    expect(replied.body).toMatchObject({ status: 'negotiating', stage: 'Llamar el lunes' });
    expect(replied.body.stageUpdatedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Cambiar solo el estado conserva la etapa.
    const kept = await request(app)
      .patch(`/api/quotes/${created.body.id}/status`)
      .send({ status: 'sent' })
      .expect(200);
    expect(kept.body.stage).toBe('Llamar el lunes');

    // Vacío = sin etapa.
    const cleared = await request(app)
      .patch(`/api/quotes/${created.body.id}/status`)
      .send({ status: 'sent', stage: '' })
      .expect(200);
    expect(cleared.body).toMatchObject({ stage: null, stageUpdatedOn: null });
    await request(app)
      .patch(`/api/quotes/${created.body.id}/status`)
      .send({ status: 'sent', stage: 'Cliente respondió' })
      .expect(200);

    const list = await request(app).get('/api/quotes?q=300').expect(200);
    expect(list.body[0]).toMatchObject({
      contactName: 'Contacto Demo',
      contactPhone: '300 000 0000',
      stage: 'Cliente respondió',
    });
  });

  it('filtra el listado por tipo de servicio', async () => {
    const preventive = { ...sampleDraft(), serviceType: 'preventive' as const };
    const supply = { ...sampleDraft(), serviceType: 'supply' as const };
    await request(app).post('/api/quotes').send(preventive).expect(201);
    await request(app).post('/api/quotes').send(supply).expect(201);
    const list = await request(app).get('/api/quotes?serviceType=preventive').expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].serviceType).toBe('preventive');
    await request(app).get('/api/quotes?serviceType=otro').expect(422);
  });

  it('investiga al cliente y devuelve el resultado estructurado con fecha', async () => {
    const res = await request(app)
      .post('/api/research')
      .send({ clientName: 'Comercial Demo S.A.S.', businessUnit: 'anti_theft' })
      .expect(200);
    expect(res.body).toMatchObject({ sector: 'Comercio', imageTheme: 'retail' });
    expect(res.body.researchedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await request(app).post('/api/research').send({ clientName: '' }).expect(422);
    const fail = await request(app).post('/api/research').send({ clientName: 'Falla Demo' }).expect(503);
    expect(fail.body.error.code).toBe('research_failed');
  });

  it('trae fotos reales de la web con su crédito; sin llave de Google no hay mapa', async () => {
    const q = await createQuote();
    const res = await request(app)
      .post('/api/research/photos')
      .send({ quoteId: q.id, pages: [{ url: 'https://www.clinica-demo.test/', title: 'Clínica Demo' }] })
      .expect(201);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ credit: 'clinica-demo.test', sourceTitle: 'Clínica Demo' });
    await request(app).get(`/api/attachments/${res.body[0].attachmentId}/file`).expect(200);
    const caps = await request(app).get('/api/research/capabilities').expect(200);
    expect(caps.body.maps).toBe(false);
    await request(app).post('/api/research/map').send({ quoteId: q.id, query: 'Barranquilla' }).expect(503);
  });

  it('genera la imagen alusiva y la guarda como adjunto de la cotización', async () => {
    const q = await createQuote();
    const prompt = 'Retail store interior with anti-theft gates';
    const img = await request(app)
      .post('/api/research/images')
      .send({ quoteId: q.id, slot: 'need', prompt })
      .expect(201);
    expect(img.body).toMatchObject({
      quoteId: q.id,
      mimeType: 'image/jpeg',
      fileName: 'imagen-ia-operacion.jpg',
    });
    await request(app).get(`/api/attachments/${img.body.id}/file`).expect(200);
    await request(app)
      .post('/api/research/images')
      .send({ quoteId: '00000000-0000-4000-8000-000000000000', slot: 'need', prompt })
      .expect(404);
  });

  it('guarda la oferta editada a mano y la copia no la hereda', async () => {
    const q = await createQuote();
    const { id: _i, number: _n, version, createdAt: _c, updatedAt: _u, ...draft } = q;
    const offerOverride = {
      html: '<section>Texto editado</section>',
      editedAt: '2026-10-31T10:00:00.000Z',
      version: 2,
    };
    const saved = await request(app)
      .put(`/api/quotes/${q.id}`)
      .send({ version, quote: { ...draft, offerOverride } })
      .expect(200);
    expect(saved.body.offerOverride).toEqual(offerOverride);
    const dup = await request(app).post(`/api/quotes/${q.id}/duplicate`).expect(201);
    expect(dup.body.offerOverride).toBeNull();
  });

  it('duplica con número nuevo y borra lógicamente', async () => {
    const q = await createQuote();
    const dup = await request(app).post(`/api/quotes/${q.id}/duplicate`).expect(201);
    expect(dup.body.number).toBe('OT-0002');
    expect(dup.body.items[0].description).toBe('Cámara bala IP');
    await request(app).delete(`/api/quotes/${q.id}`).expect(204);
    await request(app).get(`/api/quotes/${q.id}`).expect(404);
    const third = await createQuote();
    expect(third.number).toBe('OT-0003'); // los números no se reutilizan
  });

  it('sustituye: crea una nueva y vincula la anterior', async () => {
    const original = await createQuote();
    const res = await request(app).post(`/api/quotes/${original.id}/supersede`).expect(201);
    expect(res.body.number).toBe('OT-0002');
    expect(res.body.supersedesNumber).toBe('OT-0001');
    expect(res.body.supersededByNumber).toBeNull();

    const old = await request(app).get(`/api/quotes/${original.id}`).expect(200);
    expect(old.body.status).toBe('replaced');
    expect(old.body.supersededByNumber).toBe('OT-0002');

    const list = await request(app).get('/api/quotes').expect(200);
    const row = list.body.find((q: Quote) => q.number === 'OT-0001');
    expect(row).toMatchObject({ status: 'replaced', supersededByNumber: 'OT-0002' });

    // Una copia normal no hereda el vínculo.
    const dup = await request(app).post(`/api/quotes/${res.body.id}/duplicate`).expect(201);
    expect(dup.body.supersedesNumber).toBeNull();

    // No se puede sustituir dos veces la misma cotización.
    await request(app).post(`/api/quotes/${original.id}/supersede`).expect(409);
  });

  it('guarda el tipo de servicio en el resumen', async () => {
    const draft = sampleDraft();
    draft.serviceType = 'preventive';
    const q = await createQuote(draft);
    const list = await request(app).get('/api/quotes').expect(200);
    expect(list.body.find((x: Quote) => x.id === q.id)?.serviceType).toBe('preventive');
  });

  it('aprende el catálogo al guardar', async () => {
    await createQuote();
    const res = await request(app).get('/api/catalog?q=cámara').expect(200);
    expect(res.body.items[0]).toMatchObject({ description: 'Cámara bala IP', unitPrice: 183_200 });
  });

  it('genera el análisis de costos en Excel', async () => {
    const q = await createQuote();
    const res = await request(app)
      .get(`/api/quotes/${q.id}/cost-analysis.xlsx`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const wb = XLSX.read(res.body as Buffer, { type: 'buffer' });
    expect(wb.SheetNames).toEqual([
      'Resumen auditoría',
      'Materiales y M.O.',
      'Personal fijo',
      'Otros costos',
    ]);
  });
});

describe('importación', () => {
  it('lee un Excel de proveedor', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ['Descripción', 'Cantidad', 'Precio unitario'],
        ['Cámara domo IP', 6, 210000],
      ]),
      'Hoja1',
    );
    const file = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const res = await request(app)
      .post('/api/imports/spreadsheet')
      .attach('file', file, 'proveedor.xlsx')
      .expect(200);
    expect(res.body.rows).toEqual([
      { description: 'Cámara domo IP', unit: 'UN', quantity: 6, currency: 'COP', unitPrice: 210000 },
    ]);
  });

  it('documento: adjunta a la cotización y extrae con IA', async () => {
    const q = await createQuote();
    const res = await request(app)
      .post('/api/imports/document')
      .field('quoteId', q.id)
      .attach('file', PDF_BYTES, 'cotizacion.pdf')
      .expect(200);
    expect(res.body.method).toBe('ai');
    expect(res.body.rows[0].description).toBe('Detector de humo');
    const list = await request(app).get(`/api/quotes/${q.id}/attachments`).expect(200);
    expect(list.body[0]).toMatchObject({ fileName: 'cotizacion.pdf', mimeType: 'application/pdf' });
    await request(app)
      .get(`/api/attachments/${list.body[0].id}/file`)
      .expect(200)
      .expect('Content-Type', /pdf/);
  });

  it('rechaza archivos que no son PDF ni imagen aunque digan .pdf', async () => {
    const res = await request(app)
      .post('/api/imports/document')
      .attach('file', Buffer.from('<script>alert(1)</script>'), 'malo.pdf')
      .expect(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('asocia precios del proveedor a los ítems existentes y reporta lo que no relaciona', async () => {
    const res = await request(app)
      .post('/api/imports/match')
      .send({
        items: [
          { id: 'a', description: 'Estacion Manual', unit: 'Und', quantity: 6, clientRef: '5' },
          { id: 'b', description: 'Panel de detencion', unit: 'Und', quantity: 1, clientRef: '23' },
        ],
        rows: [
          {
            description: 'Estación manual de doble acción',
            unit: 'UN',
            quantity: 6,
            currency: 'COP',
            unitPrice: 120732,
          },
          { description: 'Cámara domo IP', unit: 'UN', quantity: 2, currency: 'COP', unitPrice: 350000 },
        ],
      })
      .expect(200);
    expect(res.body.method).toBe('rules');
    expect(res.body.items[0]).toMatchObject({ itemId: 'a', status: 'ok', unitPrice: 120732 });
    expect(res.body.items[1]).toMatchObject({ itemId: 'b', status: 'none' });
    expect(res.body.unmatchedRows).toEqual([{ row: 1, reason: expect.stringMatching(/No se identificó/) }]);
  });

  it('rechaza una asociación sin ítems', async () => {
    await request(app).post('/api/imports/match').send({ items: [], rows: [] }).expect(422);
  });
});

describe('respaldo', () => {
  it('importa el respaldo del cotizador v68 y conserva los números', async () => {
    const legacy = {
      version: 1,
      fecha: '2026-05-01',
      index: [{ id: 'OT-0007' }],
      quotes: {
        'OT-0007': {
          quoteId: 'OT-0007',
          clientName: 'Cliente legado',
          estado: 'Aprobada',
          unidadNegocio: 'Incendios',
          items: [{ id: 'x', desc: 'Detector', qty: 2, price: 100000, currency: 'COP', moPct: 35 }],
          attachments: [
            { name: 'prov.pdf', data: `data:application/pdf;base64,${PDF_BYTES.toString('base64')}` },
          ],
        },
      },
    };
    const res = await request(app)
      .post('/api/backup/import')
      .attach('file', Buffer.from(JSON.stringify(legacy)), 'respaldo.json')
      .expect(200);
    expect(res.body).toMatchObject({ imported: 1, attachments: 1 });

    const list = await request(app).get('/api/quotes').expect(200);
    expect(list.body[0]).toMatchObject({ number: 'OT-0007', status: 'won', businessUnit: 'fire' });
    const next = await createQuote();
    expect(next.number).toBe('OT-0008');
  });

  it('una cotización eliminada libera su número para la importación', async () => {
    const empty = await createQuote();
    expect(empty.number).toBe('OT-0001');
    await request(app).delete(`/api/quotes/${empty.id}`).expect(204);
    const legacy = {
      version: 1,
      fecha: '2026-10-12',
      index: [{ id: 'OT-0001' }],
      quotes: { 'OT-0001': { quoteId: 'OT-0001', clientName: 'Cliente legado', items: [] } },
    };
    const res = await request(app)
      .post('/api/backup/import')
      .attach('file', Buffer.from(JSON.stringify(legacy)), 'respaldo.json')
      .expect(200);
    expect(res.body.warnings).toEqual([]);
    const list = await request(app).get('/api/quotes').expect(200);
    expect(list.body.map((q: Quote) => q.number)).toEqual(['OT-0001']);
  });

  it('reimportar el mismo respaldo no crea copias', async () => {
    await createQuote();
    const exp = await request(app).get('/api/backup/export').expect(200);
    const res = await request(app)
      .post('/api/backup/import')
      .attach('file', Buffer.from(exp.text), 'respaldo.json')
      .expect(200);
    expect(res.body).toMatchObject({ imported: 0, updated: 0, unchanged: 1 });
    const list = await request(app).get('/api/quotes').expect(200);
    expect(list.body.map((q: Quote) => q.number)).toEqual(['OT-0001']);
  });

  it('fusiona: agrega lo que falta, actualiza lo que cambió y respeta la TRM del respaldo', async () => {
    const a = await createQuote();
    const exp = JSON.parse((await request(app).get('/api/backup/export').expect(200)).text);
    // En el respaldo: OT-0001 se editó después (otra TRM y su fecha) y hay una cotización nueva.
    const edited = {
      ...exp.quotes[0],
      exchangeRate: 3592.03,
      exchangeRateOn: '2026-11-20',
      exchangeRateSource: 'trm-oficial',
      client: { ...exp.quotes[0].client, project: 'Proyecto actualizado' },
      updatedAt: '2999-01-01T00:00:00.000Z',
    };
    const extra = {
      ...exp.quotes[0],
      id: 'id-que-no-existe',
      number: 'OT-0050',
      exchangeRate: 3200,
      exchangeRateOn: null,
    };
    const backup = { ...exp, quotes: [edited, extra] };
    const res = await request(app)
      .post('/api/backup/import')
      .attach('file', Buffer.from(JSON.stringify(backup)), 'respaldo.json')
      .expect(200);
    expect(res.body).toMatchObject({ imported: 1, updated: 1, unchanged: 0, skipped: 0 });

    const list = await request(app).get('/api/quotes').expect(200);
    expect(list.body.map((q: Quote) => q.number).sort()).toEqual(['OT-0001', 'OT-0050']);
    const updated = (await request(app).get(`/api/quotes/${a.id}`).expect(200)).body as Quote;
    expect(updated).toMatchObject({
      exchangeRate: 3592.03,
      exchangeRateOn: '2026-11-20',
      exchangeRateSource: 'trm-oficial',
    });
    expect(updated.client.project).toBe('Proyecto actualizado');
    const added = list.body.find((q: Quote) => q.number === 'OT-0050');
    const full = (await request(app).get(`/api/quotes/${added.id}`).expect(200)).body as Quote;
    expect(full).toMatchObject({ exchangeRate: 3200, exchangeRateOn: null });
  });

  it('si la cotización del cotizador es más reciente, no la pisa', async () => {
    await createQuote();
    const exp = JSON.parse((await request(app).get('/api/backup/export').expect(200)).text);
    const old = {
      ...exp.quotes[0],
      client: { ...exp.quotes[0].client, project: 'Versión vieja' },
      updatedAt: '2000-01-01T00:00:00.000Z',
    };
    const res = await request(app)
      .post('/api/backup/import')
      .attach('file', Buffer.from(JSON.stringify({ ...exp, quotes: [old] })), 'respaldo.json')
      .expect(200);
    expect(res.body).toMatchObject({ imported: 0, updated: 0, skipped: 1 });
    expect(res.body.warnings[0]).toMatch(/más reciente/);
  });
});

describe('otros módulos', () => {
  it('TRM oficial de una fecha (la de la oferta)', async () => {
    const res = await request(app).get('/api/exchange-rate?date=2026-10-08').expect(200);
    expect(res.body).toMatchObject({ rate: 4012.55, source: 'trm-oficial', validOn: '2026-10-08' });
    await request(app).get("/api/exchange-rate?date=2026-10-08' OR 1=1").expect(400);
  });

  it('TRM oficial', async () => {
    const res = await request(app).get('/api/exchange-rate').expect(200);
    expect(res.body).toMatchObject({ rate: 4012.55, source: 'trm-oficial', validOn: '2026-10-08' });
  });

  it('indicadores', async () => {
    const q = await createQuote();
    await request(app).patch(`/api/quotes/${q.id}/status`).send({ status: 'won' }).expect(200);
    const res = await request(app).get('/api/analytics/dashboard').expect(200);
    expect(res.body.byStatus.won.count).toBe(1);
    expect(res.body.closeRatePct).toBe(100);
  });

  it('configuración de la empresa', async () => {
    const current = (await request(app).get('/api/settings/company').expect(200)).body;
    const saved = await request(app)
      .put('/api/settings/company')
      .send({ ...current, signatoryName: 'Nombre de prueba' })
      .expect(200);
    expect(saved.body.signatoryName).toBe('Nombre de prueba');
  });

  it('404 en rutas desconocidas de la API', async () => {
    await request(app).get('/api/no-existe').expect(404);
  });
});

describe('envío y guardado de la oferta', () => {
  it('informa qué está configurado', async () => {
    const res = await request(app).get('/api/offers/capabilities').expect(200);
    expect(res.body).toEqual({ email: true, from: 'cotizaciones@example.com', folder: true });
  });

  it('guarda el PDF y el análisis de costos en la carpeta de la unidad y el cliente', async () => {
    const q = await createQuote();
    const res = await request(app)
      .post(`/api/offers/${q.id}/save`)
      .attach('file', PDF_BYTES, 'oferta.pdf')
      .expect(200);
    expect(res.body.folder).toBe(path.join('CCTV', `${q.number} - Cliente de prueba`));
    const dir = path.join(tmp, 'ofertas', res.body.folder);
    expect(fs.readdirSync(dir).sort()).toEqual([
      `Propuesta ${q.number} - Cliente de prueba - análisis de costos.xlsx`,
      `Propuesta ${q.number} - Cliente de prueba.pdf`,
    ]);
    expect(fs.readFileSync(path.join(dir, `Propuesta ${q.number} - Cliente de prueba.pdf`))).toEqual(
      PDF_BYTES,
    );
  });

  it('rechaza un archivo que no es PDF', async () => {
    const q = await createQuote();
    await request(app)
      .post(`/api/offers/${q.id}/save`)
      .attach('file', Buffer.from('hola'), 'oferta.pdf')
      .expect(400);
  });

  it('envía el PDF (sin el análisis), marca la cotización como enviada y la guarda', async () => {
    const q = await createQuote();
    const res = await request(app)
      .post(`/api/offers/${q.id}/email`)
      .field('to', 'cliente@example.com, compras@example.com')
      .field('cc', '')
      .field('subject', 'Propuesta')
      .field('body', 'Adjunto la propuesta.')
      .attach('file', PDF_BYTES, 'oferta.pdf')
      .expect(200);
    expect(res.body.to).toEqual(['cliente@example.com', 'compras@example.com']);
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0]!.attachments.map((a) => a.contentType)).toEqual(['application/pdf']);
    expect(res.body.saved.files).toHaveLength(2);
    const after = (await request(app).get(`/api/quotes/${q.id}`).expect(200)).body as Quote;
    expect(after.followUp.sendStatus).toBe('sent');
  });

  it('valida los correos y avisa si el servidor rechaza el envío', async () => {
    const q = await createQuote();
    const send = (to: string) =>
      request(app)
        .post(`/api/offers/${q.id}/email`)
        .field('to', to)
        .field('subject', 'Propuesta')
        .field('body', 'Adjunto la propuesta.')
        .attach('file', PDF_BYTES, 'oferta.pdf');
    await send('no-es-correo').expect(422);
    const res = await send('rebota@example.com').expect(502);
    expect(res.body.error.message).toBe('Rechazado por el servidor.');
    const after = (await request(app).get(`/api/quotes/${q.id}`).expect(200)).body as Quote;
    expect(after.followUp.sendStatus).not.toBe('sent');
  });
});
