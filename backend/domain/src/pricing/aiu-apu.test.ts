import { describe, expect, it } from 'vitest';
import { blankItem, createEmptyDraft } from '../factories';
import type { QuoteDraft } from '../schemas';
import { computeQuote } from './engine';

/**
 * Cotización AIU armada por APU (análisis de precios unitarios), como en los presupuestos de
 * licitación: cada ítem entra con su precio unitario del APU (material con IVA de compra + mano de
 * obra + herramienta) y el AIU se aplica UNA vez sobre el costo directo:
 *   total = costo directo × (1 + A + I + U) + IVA × U
 * Los números son ficticios, con la misma estructura que el presupuesto de referencia (cantidades
 * decimales en cable y tubería, A con decimales, IVA solo sobre la utilidad).
 */
const APU: Array<{ unit: string; qty: number; pu: number }> = [
  { unit: 'und', qty: 1, pu: 9_850_000 }, // panel
  { unit: 'und', qty: 22, pu: 346_250 }, // detector de humo
  { unit: 'und', qty: 19, pu: 380_970 }, // estación manual
  { unit: 'und', qty: 57, pu: 363_800 }, // sirena estrobo
  { unit: 'ml', qty: 2424.22, pu: 4_840 }, // cable (cantidad decimal)
  { unit: 'ml', qty: 847.54, pu: 22_873 }, // tubería EMT (cantidad decimal)
  { unit: 'und', qty: 468.535, pu: 14_199 }, // soportes (cantidad decimal)
  { unit: 'GL', qty: 1, pu: 11_671_170 }, // programación y pruebas
];
const AIU = { adminPct: 23.02, contingencyPct: 5, profitPct: 12, vatOnProfitPct: 19 };

function apuDraft(internal: Partial<QuoteDraft['pricing']> = {}): QuoteDraft {
  const d = createEmptyDraft();
  return {
    ...d,
    staff: [],
    laborActivities: [],
    otherCosts: [],
    items: APU.map((r, k) => ({
      ...blankItem(`Ítem ${k + 1}`, r.unit),
      quantity: r.qty,
      unitPrice: r.pu,
      laborPct: 0,
    })),
    pricing: {
      ...d.pricing,
      method: 'aiu',
      // Como en el presupuesto por APU: sin recargos ni margen internos (los cubre el AIU).
      marginPct: 0,
      policiesPct: 0,
      taxesPct: 0,
      financingPct: 0,
      contingencyPct: 0,
      adminPct: 0,
      aiu: AIU,
      ...internal,
    },
  };
}

describe('cotización AIU por APU (igual al presupuesto de licitación)', () => {
  const b = computeQuote(apuDraft());
  const t = b.totals;
  // Lo que da la hoja de cálculo, al peso de cada línea
  const lines = APU.map((r) => Math.round(r.qty * r.pu));
  const direct = lines.reduce((s, x) => s + x, 0);

  it('cada ítem sale a su precio unitario del APU y cada línea es cantidad × precio', () => {
    APU.forEach((r, k) => {
      expect(b.items[k]!.saleUnitPrice).toBe(r.pu);
      expect(b.items[k]!.saleTotal).toBe(lines[k]);
    });
    expect(t.subtotal).toBe(direct);
  });

  it('A, I y U se calculan una sola vez sobre el costo directo, e IVA solo sobre la utilidad', () => {
    expect(t.aiu!.admin).toBe(Math.round((direct * AIU.adminPct) / 100));
    expect(t.aiu!.contingency).toBe(Math.round((direct * AIU.contingencyPct) / 100));
    expect(t.aiu!.profit).toBe(Math.round((direct * AIU.profitPct) / 100));
    expect(t.aiu!.vatOnProfit).toBe(
      Math.round((((direct * AIU.profitPct) / 100) * AIU.vatOnProfitPct) / 100),
    );
    expect(t.total).toBe(t.aiu!.subtotal + t.aiu!.vatOnProfit);
  });

  it('el total coincide con la fórmula del presupuesto (costo × (1 + A + I + U) + IVA × U) al peso', () => {
    const a = AIU.adminPct / 100;
    const i = AIU.contingencyPct / 100;
    const u = AIU.profitPct / 100;
    const sheet = direct * (1 + a + i + u) + direct * u * (AIU.vatOnProfitPct / 100);
    expect(Math.abs(t.total - sheet)).toBeLessThanOrEqual(2);
  });

  it('si además se dejan recargos o margen internos, el precio ya no es el del presupuesto', () => {
    // Recargos de 22% y margen de 10% encima del AIU: cada ítem sube 35,6% (doble cobro).
    const doble = computeQuote(
      apuDraft({
        policiesPct: 3,
        taxesPct: 7,
        financingPct: 3,
        contingencyPct: 4,
        adminPct: 5,
        marginPct: 10,
      }),
    );
    expect(doble.items[0]!.saleUnitPrice / APU[0]!.pu).toBeCloseTo(1.22 / 0.9, 3);
    expect(doble.totals.total).toBeGreaterThan(t.total * 1.35);
  });
});
