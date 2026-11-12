import {
  DEFAULT_BENEFITS_FACTOR,
  DEFAULT_CLOSURE_CATEGORIES,
  type BusinessUnit,
  type Complexity,
  type PaymentMode,
  type QuoteStatus,
  type Solution,
} from '../constants';
import { createEmptyDraft, newRowId } from '../factories';
import { computeQuote } from '../pricing/engine';
import { quoteDraftSchema, type QuoteDraft } from '../schemas';

/**
 * REEMPLAZO TEMPORAL. El archivo original nunca se subió al repositorio (lo ignoraba la regla
 * `legacy/` del .gitignore). Cuando llegue el de Diego, borrar este y usar el suyo.
 *
 * Convierte el respaldo del cotizador de un solo archivo (v40–v68):
 *   { version: 1, fecha, index: [{ id, ... }], quotes: { "OT-0001": { quoteId, ... } } }
 * Los nombres de campos y las fórmulas siguen `pricing/legacy-reference.test-helper.ts`.
 */

export interface LegacyImportedQuote {
  draft: QuoteDraft;
  legacyNumber: string;
  attachments: Array<{ fileName: string; dataUrl: string }>;
}

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);

/** Respaldo de la v68: trae `quotes` (objeto o lista) y no es el formato nuevo. */
export function isLegacyBackup(data: unknown): boolean {
  if (!isObject(data) || data.format === 'ggis-cotizador') return false;
  return isObject(data.quotes) || (Array.isArray(data.quotes) && Array.isArray(data.index));
}

const STATUS: Record<string, QuoteStatus> = {
  enviada: 'sent',
  'en negociación': 'negotiating',
  'en negociacion': 'negotiating',
  aprobada: 'won',
  adjudicada: 'won',
  rechazada: 'lost',
  perdida: 'lost',
  reemplazada: 'replaced',
  sustituida: 'replaced',
};

const UNIT: Record<string, BusinessUnit> = {
  cctv: 'cctv',
  incendios: 'fire',
  'control acceso': 'access_control',
  'control de acceso': 'access_control',
  antihurto: 'anti_theft',
  solt: 'solt',
};

const SOLUTION: Record<string, Solution> = {
  cctv: 'cctv',
  incendios_deteccion: 'fire_detection',
  incendios_extincion: 'fire_suppression',
  control_acceso: 'access_control',
  antihurto: 'anti_theft',
  solt: 'solt',
  custom: 'custom',
};

const UNIT_FROM_SOLUTION: Partial<Record<Solution, BusinessUnit>> = {
  cctv: 'cctv',
  fire_detection: 'fire',
  fire_suppression: 'fire',
  access_control: 'access_control',
  anti_theft: 'anti_theft',
  solt: 'solt',
};

const COMPLEXITY: Record<string, Complexity> = { baja: 'low', media: 'medium', alta: 'high' };

const PAYMENT: Record<string, PaymentMode> = {
  anticipado: 'prepaid',
  'anticipo + saldo': 'advance_balance',
  'anticipo + financiación': 'advance_financing',
  'anticipo + financiacion': 'advance_financing',
  'contado contra entrega': 'cash_on_delivery',
  crédito: 'credit',
  credito: 'credit',
};

const key = (v: unknown) => String(v ?? '').trim().toLowerCase();
const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const isoDate = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : null);

/** Número de la v68 (a veces guardado como texto o vacío). */
function num(v: unknown, fallback = 0, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || String(v ?? '').trim() === '') return fallback;
  return Math.min(Math.max(n, min), max);
}

/**
 * Porcentaje de la v68: si el campo existe pero está vacío vale 0 (así lo calculaba la v68,
 * `Number(x) || 0`); el valor predeterminado solo aplica cuando el campo no existe.
 */
function pctOf(v: unknown, fallback: number, max = 1000): number {
  return v === undefined || v === null ? fallback : num(v, 0, 0, max);
}

/** Primer correo válido del texto ("a@x.com; b@x.com", "Nombre <a@x.com>", "N/A"). */
function firstEmail(v: unknown): { email: string; extra: string[] } {
  const found = String(v ?? '').match(/[^\s<>;,]+@[^\s<>;,]+\.[^\s<>;,]+/g) ?? [];
  return { email: found[0] ?? '', extra: found.slice(1) };
}

function convertQuote(number: string, q: Raw, warnings: string[]): LegacyImportedQuote {
  const warn = (msg: string) => warnings.push(`${number}: ${msg}`);
  const d = createEmptyDraft();

  const estado = key(q.estado);
  d.status = STATUS[estado] ?? 'sent';
  if (estado && !STATUS[estado]) warn(`estado "${String(q.estado)}" desconocido; se importó como Enviada.`);
  d.nextFollowUp = isoDate(q.proximoSeguimiento);

  d.solution = SOLUTION[key(q.solution)] ?? null;
  d.businessUnit = UNIT[key(q.unidadNegocio)] ?? (d.solution ? (UNIT_FROM_SOLUTION[d.solution] ?? null) : null);
  d.complexity = COMPLEXITY[key(q.complejidad)] ?? 'medium';

  const { email, extra } = firstEmail(q.contactEmail);
  const rawEmail = str(q.contactEmail, 300);
  const contactBase = str(q.contactName, 200);
  d.client = {
    ...d.client,
    name: str(q.clientName, 200),
    project: str(q.projectName, 300),
    contact: contactBase,
    email,
    city: str(q.city, 120) || d.client.city,
  };
  if (extra.length) warn(`tenía varios correos; se guardó ${email} (los otros: ${extra.join(', ')}).`);
  else if (rawEmail && !email && key(rawEmail) !== 'n/a') warn(`el correo "${rawEmail}" no es válido; la cotización quedó sin correo.`);

  d.issueDate = isoDate(q.quoteDate) ?? d.issueDate;
  d.validDays = Math.round(num(q.validDays, d.validDays, 1, 365));
  d.exchangeRate = num(q.trm, 0) > 0 ? num(q.trm) : d.exchangeRate;
  d.importCostPct = num(q.nacPct, d.importCostPct, 0, 1000);

  d.items = (Array.isArray(q.items) ? q.items : []).filter(isObject).map((i) => {
    const desc = String(i.desc ?? '').trim();
    if (desc.length > 500) warn(`la descripción de un ítem tenía ${desc.length} caracteres; se recortó a 500.`);
    const override = num(i.ventaOverride, 0);
    return {
      id: str(i.id, 64) || newRowId(),
      description: desc.slice(0, 500),
      unit: str(i.unit, 20),
      quantity: num(i.qty),
      currency: key(i.currency) === 'usd' ? ('USD' as const) : ('COP' as const),
      unitPrice: num(i.price),
      applyImportCost: !!i.nacIncluded,
      supplierVatIncluded: !!i.ivaIncluded,
      laborPct: num(i.moPct, 0, 0, 1000),
      carriesFixedLabor: !!i.moDirect,
      complexity: COMPLEXITY[key(i.complejidadItem)] ?? 'medium',
      salePriceOverride: override > 0 ? override : null,
      pipeLengthM: null,
      pipePricePerTube: false,
      notes: '',
    };
  });

  d.staff = (Array.isArray(q.staff) ? q.staff : []).filter(isObject).map((s) => ({
    id: str(s.id, 64) || newRowId(),
    role: str(s.role, 200),
    quantity: 1,
    monthlySalary: num(s.salario),
    benefitsFactor: num(s.factor, DEFAULT_BENEFITS_FACTOR, 0, 5),
    transportAllowance: !!s.auxTransporte,
    days: num(s.dias),
    hasOvertime: !!s.tieneExtra,
    overtime: {
      extraDay: num(s.hExtraDiurna),
      extraNight: num(s.hExtraNocturna),
      nightSurcharge: num(s.hRecargoNocturno),
      holidayDay: num(s.hDomDiurna),
      holidayNight: num(s.hDomNocturna),
      holidayExtraDay: num(s.hDomExtraDiurna),
      holidayExtraNight: num(s.hDomExtraNocturna),
    },
  }));

  const lines = (v: unknown) =>
    (Array.isArray(v) ? v : []).filter(isObject).map((l) => ({
      id: str(l.id, 64) || newRowId(),
      concept: str(l.concepto, 200),
      quantity: num(l.qty),
      unitPrice: num(l.price),
    }));
  d.laborActivities = lines(q.moExtra);
  d.otherCosts = lines(q.otros);
  // La v68 cobraba el personal y los otros costos aunque ningún ítem tuviera cantidad; el
  // cotizador nuevo solo factura ítems con descripción y cantidad.
  if (!d.items.some((i) => i.description.trim() && i.quantity > 0) && computeQuote(d).totals.directCost > 0)
    warn('no tiene ítems con descripción y cantidad, así que su total queda en $0. Revisa los ítems.');

  const method = key(q.method);
  if (method && method !== 'simple' && method !== 'aiu')
    warn(`método "${String(q.method)}" retirado; se convirtió a AIU. Revisa el precio.`);
  const p = d.pricing;
  d.pricing = {
    method: method === 'simple' ? 'simple' : method ? 'aiu' : p.method,
    marginPct: pctOf(q.marginPct, p.marginPct, 95),
    policiesPct: pctOf(q.polizasPct, p.policiesPct),
    taxesPct: pctOf(q.impuestosPct, p.taxesPct),
    financingPct: pctOf(q.financiamientoPct, p.financingPct),
    contingencyPct: pctOf(q.otrosPct, p.contingencyPct),
    adminPct: pctOf(q.adminCostPct, p.adminPct),
    vatPct: pctOf(q.ivaPctSimple, p.vatPct),
    aiu: {
      adminPct: pctOf(q.adminPct, p.aiu.adminPct),
      contingencyPct: pctOf(q.impPct, p.aiu.contingencyPct),
      profitPct: pctOf(q.utilPct, p.aiu.profitPct),
      vatOnProfitPct: pctOf(q.ivaPctAiu, p.aiu.vatOnProfitPct),
    },
  };

  const t = d.terms;
  const pago = key(q.condPago);
  if (pago && !PAYMENT[pago]) warn(`forma de pago "${String(q.condPago)}" desconocida; se dejó la predeterminada.`);
  d.terms = {
    deliveryNational: str(q.entregaNacional, 200) || t.deliveryNational,
    deliveryImport: str(q.entregaImportacion, 200) || t.deliveryImport,
    installationTime: str(q.tiempoInstalacion, 200) || t.installationTime,
    paymentMode: PAYMENT[pago] ?? t.paymentMode,
    financingDays: Math.round(num(q.diasFinanciacion, t.financingDays, 0, 720)),
    advancePct: num(q.pagoAnticipo, 0, 0, 1000),
    progressPct: num(q.pagoAvance, 0, 0, 1000),
    onDeliveryPct: num(q.pagoEntrega, 0, 0, 1000),
    scope: str(q.txtAlcance, 10_000) || t.scope,
    warranty: str(q.txtGarantia, 5_000) || t.warranty,
    exclusions: str(q.txtExclusiones, 5_000) || t.exclusions,
    generalConditions: str(q.txtGenerales, 5_000) || t.generalConditions,
    paymentPlan: [],
    paymentNote: '',
  };

  const cats = (Array.isArray(q.bitacoraCategorias) ? q.bitacoraCategorias : [])
    .filter(isObject)
    .map((c) => ({ id: str(c.id, 64), name: str(c.nombre, 120) }))
    .filter((c) => c.id && c.name);
  const categories = cats.length ? cats : DEFAULT_CLOSURE_CATEGORIES.map((c) => ({ ...c }));
  const entries = (Array.isArray(q.bitacoraCostos) ? q.bitacoraCostos : []).filter(isObject).map((e) => ({
    id: str(e.id, 64) || newRowId(),
    date: isoDate(e.fecha ?? e.date) ?? '',
    concept: str(e.concepto ?? e.concept, 300),
    amount: num(e.monto ?? e.valor ?? e.amount, 0, -Number.MAX_SAFE_INTEGER),
    categoryId: str(e.categoria ?? e.categoryId, 64) || categories[0]!.id,
  }));
  d.closure = {
    ...d.closure,
    categories,
    entries,
    actualSale: num(q.realVenta) > 0 ? num(q.realVenta) : null,
    closedOn: isoDate(q.realFecha),
    notes: str(q.realNotas, 5_000),
    legacyActualCost: num(q.realCosto) > 0 ? num(q.realCosto) : null,
  };

  const attachments = (Array.isArray(q.attachments) ? q.attachments : [])
    .filter(isObject)
    .map((a) => ({ fileName: str(a.name ?? a.fileName, 200) || 'adjunto', dataUrl: String(a.data ?? a.dataUrl ?? '') }))
    .filter((a) => a.dataUrl.startsWith('data:'));

  return { draft: quoteDraftSchema.parse(d), legacyNumber: number, attachments };
}

export function fromLegacyBackup(data: unknown): { quotes: LegacyImportedQuote[]; warnings: string[] } {
  const warnings: string[] = [];
  const raw = isObject(data) ? data.quotes : undefined;
  const list: Raw[] = (Array.isArray(raw) ? raw : isObject(raw) ? Object.values(raw) : []).filter(isObject);
  const quotes: LegacyImportedQuote[] = [];
  for (const q of list) {
    const number = str(q.quoteId, 40);
    if (!number) {
      warnings.push('Una cotización sin número OT se omitió.');
      continue;
    }
    try {
      quotes.push(convertQuote(number, q, warnings));
    } catch (err) {
      warnings.push(`${number}: no se pudo convertir y se omitió (${(err as Error).message.slice(0, 200)}).`);
    }
  }
  return { quotes, warnings };
}
