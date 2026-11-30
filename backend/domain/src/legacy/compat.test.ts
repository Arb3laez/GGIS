import { describe, expect, it } from 'vitest';
import { normalizeRetiredBidFields } from './compat';

describe('normalizeRetiredBidFields', () => {
  it('convierte aiu_bid en aiu y descarta los datos de licitación/APU', () => {
    const raw = {
      pricing: { method: 'aiu_bid', marginPct: 10 },
      bid: { contractMonths: 3 },
      supplies: [{ id: 's1' }],
      apuParams: { wastePct: 5 },
      items: [{ id: 'i1', description: 'Cámara', apu: [{ id: 'a' }], subcontractorUnitPrice: 100 }],
    };
    const out = normalizeRetiredBidFields(raw) as {
      pricing: Record<string, unknown>;
      items: Array<Record<string, unknown>>;
    };

    expect(out.pricing).toEqual({ method: 'aiu', marginPct: 10 });
    expect(out).not.toHaveProperty('bid');
    expect(out).not.toHaveProperty('supplies');
    expect(out).not.toHaveProperty('apuParams');
    expect(out.items[0]).toEqual({ id: 'i1', description: 'Cámara' });
  });

  it('deja intacto un borrador que no usa la función retirada', () => {
    const raw = { pricing: { method: 'simple' }, items: [{ id: 'i1' }] };
    expect(normalizeRetiredBidFields(raw)).toEqual(raw);
  });
});
