import { z } from 'zod';
import {
  DEFAULT_CLOSURE_CATEGORIES,
  type BusinessUnit,
  type Complexity,
  type LossReason,
  type PaymentMode,
  type QuoteStatus,
  type Solution,
} from '../constants';
import { createEmptyDraft, defaultStaff, newRowId } from '../factories';
import { quoteDraftSchema, type QuoteDraft } from '../schemas';

/**
 * Migración desde el cotizador de un solo archivo (v40–v68). Recibe el respaldo que genera
 * "Exportar todas (respaldo)" ({ version, fecha, index, quotes }) y lo convierte al modelo actual.
 * Todo campo ausente toma el valor por defecto; nada del respaldo se ejecuta ni se interpreta.
 */

type Raw = Record<string, unknown>;

export interface LegacyAttachment {
  fileName: string;
  /** data URL (data:<mime>;base64,...) tal como lo guardaba la versión anterior. */
  dataUrl: string;
}

export interface LegacyQuote {
  legacyNumber: string;
  draft: QuoteDraft;
  attachments: LegacyAttachment[];
}

export interface LegacyImport {
  quotes: LegacyQuote[];
  warnings: string[];
}

const STATUS: Record<string, QuoteStatus> = {
  Enviada: 'sent',
  'En negociación': 'negotiating',
  Aprobada: 'won',
  Rechazada: 'lost',
  Reemplazada: 'replaced',
};
const UNIT: Record<string, BusinessUnit> = {
  CCTV: 'cctv',
  Incendios: 'fire',
  'Control acceso': 'access_control',
  Antihurto: 'anti_theft',
  SOLT: 'solt',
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
const LOSS: Record<string, LossReason> = {
  Precio: 'price',
  'Tiempo de entrega': 'delivery_time',
  Competencia: 'competition',
  'Presupuesto del cliente': 'client_budget',
  'Proyecto cancelado': 'project_cancelled',
  'Sin respuesta': 'no_response',
  Otro: 'other',
};
const PAYMENT: Record<string, PaymentMode> = {
  Anticipado: 'prepaid',
  'Anticipo + saldo': 'advance_balance',
  'Anticipo + financiación': 'advance_financing',
  'Contado contra entrega': 'cash_on_delivery',
  Crédito: 'credit',
};
const COMPLEXITY: Record<string, Complexity> = { baja: 'low', media: 'medium', alta: 'high' };

const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown, max = 10_000): string =>
  v === null || v === undefined ? '' : String(v).slice(0, max);
/**
 * Número con la MISMA semántica de la v68 (`Number(x) || 0`): vacío, ausente o inválido → 0.
 * Así los totales migrados coinciden exactamente con los que muestra la versión anterior.
 */
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const nonNeg = (v: unknown) => Math.max(0, num(v));
/** Texto: si la clave existe se respeta (aunque esté vacía); si no existe, se usa el valor por defecto. */
const textOr = (s: Raw, key: string, fallback: string, max = 10_000): string =>
  key in s ? str(s[key], max) : fallback;
const bool = (v: unknown) => v === true || v === 'true';
const isoDate = (v: unknown): string | null => {
  const s = str(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};
const email = (v: unknown) => {
  const s = str(v, 200).trim();
  return z.string().email().safeParse(s).success ? s : '';
};

function mapDraft(s: Raw): QuoteDraft {
  const base = createEmptyDraft();
  const status = STATUS[str(s.estado)] ?? 'sent';
  const unit = UNIT[str(s.unidadNegocio)] ?? null;
  const categories = arr(s.bitacoraCategorias).map((c) => ({
    id: str(c.id, 64) || newRowId(),
    name: str(c.nombre, 120),
  }));

  const draft: QuoteDraft = {
    ...base,
    status,
    lossReason: status === 'lost' ? (LOSS[str(s.motivoPerdida)] ?? null) : null,
    nextFollowUp: isoDate(s.proximoSeguimiento),
    client: {
      name: str(s.clientName, 200),
      project: str(s.projectName, 300),
      contact: str(s.contactName, 200),
      phone: '',
      phone2: '',
      identification: '',
      email: email(s.contactEmail),
      city: textOr(s, 'city', base.client.city, 120),
    },
    businessUnit: unit,
    complexity: COMPLEXITY[str(s.complejidad)] ?? base.complexity,
    solution: SOLUTION[str(s.solution)] ?? null,
    issueDate: isoDate(s.quoteDate) ?? base.issueDate,
    validDays: Math.min(365, Math.max(1, Math.round(num(s.validDays) || 30))),
    exchangeRate: num(s.trm) > 0 ? num(s.trm) : base.exchangeRate,
    importCostPct: nonNeg(s.nacPct),
    items: arr(s.items).map((r) => {
      const override = num(r.ventaOverride);
      return {
        id: str(r.id, 64) || newRowId(),
        description: str(r.desc, 500),
        unit: str(r.unit, 20),
        quantity: nonNeg(r.qty),
        currency: r.currency === 'USD' ? ('USD' as const) : ('COP' as const),
        unitPrice: nonNeg(r.price),
        applyImportCost: bool(r.nacIncluded),
        supplierVatIncluded: bool(r.ivaIncluded),
        laborPct: nonNeg(r.moPct),
        carriesFixedLabor: bool(r.moDirect),
        complexity: COMPLEXITY[str(r.complejidadItem)] ?? 'medium',
        salePriceOverride: override > 0 ? override : null,
        pipeLengthM: null,
        // La v68 cotizaba la tubería siempre por ML (el precio por tubo llegó después).
        pipePricePerTube: false,
        notes: '',
      };
    }),
    staff:
      (Array.isArray(s.staff) ? arr(s.staff) : null)?.map((r) => ({
        id: str(r.id, 64) || newRowId(),
        role: str(r.role, 200),
        quantity: Math.max(1, Math.floor(nonNeg(r.cantidad))),
        monthlySalary: nonNeg(r.salario),
        benefitsFactor: Math.min(5, nonNeg(r.factor)),
        transportAllowance: bool(r.auxTransporte),
        days: nonNeg(r.dias),
        hasOvertime: bool(r.tieneExtra),
        overtime: {
          extraDay: nonNeg(r.hExtraDiurna),
          extraNight: nonNeg(r.hExtraNocturna),
          nightSurcharge: nonNeg(r.hRecargoNocturno),
          holidayDay: nonNeg(r.hDomDiurna),
          holidayNight: nonNeg(r.hDomNocturna),
          holidayExtraDay: nonNeg(r.hDomExtraDiurna),
          holidayExtraNight: nonNeg(r.hDomExtraNocturna),
        },
      })) ?? defaultStaff(),
    laborActivities: arr(s.moExtra).map((r) => ({
      id: str(r.id, 64) || newRowId(),
      concept: str(r.concepto, 200),
      quantity: nonNeg(r.qty),
      unitPrice: nonNeg(r.price),
    })),
    otherCosts: arr(s.otros).map((r) => ({
      id: str(r.id, 64) || newRowId(),
      concept: str(r.concepto, 200),
      quantity: nonNeg(r.qty),
      unitPrice: nonNeg(r.price),
    })),
    pricing: {
      method: s.method === 'aiu' ? 'aiu' : 'simple',
      marginPct: Math.min(95, nonNeg(s.marginPct)),
      policiesPct: nonNeg(s.polizasPct),
      taxesPct: nonNeg(s.impuestosPct),
      financingPct: nonNeg(s.financiamientoPct),
      contingencyPct: nonNeg(s.otrosPct),
      adminPct: nonNeg(s.adminCostPct),
      vatPct: nonNeg(s.ivaPctSimple),
      aiu: {
        adminPct: nonNeg(s.adminPct),
        contingencyPct: nonNeg(s.impPct),
        profitPct: nonNeg(s.utilPct),
        vatOnProfitPct: nonNeg(s.ivaPctAiu),
      },
    },
    terms: {
      deliveryNational: textOr(s, 'entregaNacional', base.terms.deliveryNational, 200),
      deliveryImport: textOr(s, 'entregaImportacion', base.terms.deliveryImport, 200),
      installationTime: textOr(s, 'tiempoInstalacion', base.terms.installationTime, 200),
      paymentMode: PAYMENT[str(s.condPago)] ?? base.terms.paymentMode,
      financingDays: Math.min(720, Math.round(nonNeg(s.diasFinanciacion))),
      advancePct: nonNeg(s.pagoAnticipo),
      progressPct: nonNeg(s.pagoAvance),
      onDeliveryPct: nonNeg(s.pagoEntrega),
      paymentPlan: [],
      paymentNote: '',
      scope: textOr(s, 'txtAlcance', base.terms.scope),
      warranty: textOr(s, 'txtGarantia', base.terms.warranty, 5000),
      exclusions: textOr(s, 'txtExclusiones', base.terms.exclusions, 5000),
      generalConditions: textOr(s, 'txtGenerales', base.terms.generalConditions, 5000),
    },
    closure: {
      categories: categories.length ? categories : DEFAULT_CLOSURE_CATEGORIES.map((c) => ({ ...c })),
      entries: arr(s.bitacoraCostos).map((r) => ({
        id: str(r.id, 64) || newRowId(),
        date: isoDate(r.fecha) ?? '',
        concept: str(r.concepto, 300),
        amount: num(r.valor),
        categoryId: str(r.categoria, 64) || 'materiales',
      })),
      lineActuals: {},
      actualSale: num(s.realVenta) > 0 ? num(s.realVenta) : null,
      closedOn: isoDate(s.realFecha),
      notes: str(s.realNotas, 5000),
      legacyActualCost: num(s.realCosto) > 0 ? num(s.realCosto) : null,
    },
  };
  // Entradas de bitácora que apuntan a una categoría inexistente se pasan a la primera.
  const catIds = new Set(draft.closure.categories.map((c) => c.id));
  const firstCat = draft.closure.categories[0]!.id;
  draft.closure.entries = draft.closure.entries.map((e) =>
    catIds.has(e.categoryId) ? e : { ...e, categoryId: firstCat },
  );
  return draft;
}

export function isLegacyBackup(data: unknown): boolean {
  return isObj(data) && Array.isArray(data.index) && isObj(data.quotes);
}

export function fromLegacyBackup(data: unknown): LegacyImport {
  const warnings: string[] = [];
  if (!isLegacyBackup(data))
    throw new Error('El archivo no es un respaldo del cotizador (faltan "index" y "quotes").');
  const backup = data as { index: Raw[]; quotes: Raw };
  const quotes: LegacyQuote[] = [];

  for (const entry of backup.index.filter(isObj)) {
    const legacyNumber = str(entry.id, 40);
    const raw = backup.quotes[legacyNumber];
    if (!isObj(raw)) {
      warnings.push(`${legacyNumber}: no tiene datos en el respaldo, se omitió.`);
      continue;
    }
    // Los estados rápidos del listado podían quedar más actualizados que la cotización.
    const merged: Raw = { ...raw, estado: raw.estado ?? entry.estado };
    const draft = mapDraft(merged);
    const parsed = quoteDraftSchema.safeParse(draft);
    if (!parsed.success) {
      warnings.push(
        `${legacyNumber}: datos inválidos (${parsed.error.issues[0]?.message ?? 'formato'}), se omitió.`,
      );
      continue;
    }
    const attachments = arr(raw.attachments)
      .map((a) => ({ fileName: str(a.name, 200) || 'adjunto', dataUrl: str(a.data, 50_000_000) }))
      .filter((a) => a.dataUrl.startsWith('data:'));
    quotes.push({ legacyNumber, draft: parsed.data, attachments });
  }
  return { quotes, warnings };
}
