import { describe, expect, it } from 'vitest';
import { fromLegacyBackup, isLegacyBackup } from './fromLegacy';

/** Respaldo ficticio con la forma del formato v68 (sin datos reales). */
const backup = {
  version: 1,
  fecha: '2026-05-01T00:00:00.000Z',
  index: [{ id: 'OT-0001', estado: 'Rechazada' }, { id: 'OT-0002' }, { id: 'OT-0099' }],
  quotes: {
    'OT-0001': {
      quoteId: 'OT-0001',
      clientName: 'Cliente Ejemplo S.A.S.',
      projectName: 'CCTV bodega',
      contactEmail: 'no-es-un-correo',
      unidadNegocio: 'CCTV',
      estado: 'Rechazada',
      motivoPerdida: 'Precio',
      solution: 'incendios_extincion',
      quoteDate: '2026-04-10',
      trm: '4100',
      method: 'aiu',
      condPago: 'Crédito',
      items: [
        {
          id: 'a1',
          desc: 'Cámara',
          unit: 'UN',
          qty: '3',
          currency: 'USD',
          price: '120',
          nacIncluded: true,
          moPct: 35,
          moDirect: false,
          ventaOverride: '',
        },
      ],
      staff: [{ id: 's1', role: 'Técnico', salario: 2000000, factor: 1.58, auxTransporte: true, dias: 5 }],
      moExtra: [{ id: 'm1', concepto: 'Instalación', qty: 1, price: 500000 }],
      otros: [],
      attachments: [
        { id: 'x', name: 'proveedor.pdf', kind: 'PDF', data: 'data:application/pdf;base64,JVBERi0=' },
      ],
      realCosto: '1500000',
    },
    'OT-0002': { quoteId: 'OT-0002', estado: 'Aprobada', items: [] },
  },
};

describe('fromLegacyBackup', () => {
  it('reconoce el formato', () => {
    expect(isLegacyBackup(backup)).toBe(true);
    expect(isLegacyBackup({ quotes: [] })).toBe(false);
  });

  it('campos vacíos valen 0 y textos vacíos se respetan, igual que en la v68', () => {
    const { quotes } = fromLegacyBackup({
      index: [{ id: 'OT-0040' }],
      quotes: {
        'OT-0040': {
          polizasPct: '',
          otrosPct: '',
          marginPct: '20',
          txtGarantia: '',
          items: [{ id: 'i', desc: 'Cámara', qty: 1, price: 100000, moPct: '' }],
        },
      },
    });
    const d = quotes[0]!.draft;
    expect(d.pricing.policiesPct).toBe(0);
    expect(d.pricing.contingencyPct).toBe(0);
    expect(d.pricing.marginPct).toBe(20);
    expect(d.items[0]!.laborPct).toBe(0);
    expect(d.terms.warranty).toBe('');
    // Ausente (versiones viejas sin el campo) → texto por defecto
    expect(d.terms.exclusions.length).toBeGreaterThan(0);
  });

  it('convierte campos, catálogos y valores por defecto', () => {
    const { quotes, warnings } = fromLegacyBackup(backup);
    expect(quotes).toHaveLength(2);
    expect(warnings).toEqual(['OT-0099: no tiene datos en el respaldo, se omitió.']);

    const q1 = quotes[0]!;
    expect(q1.legacyNumber).toBe('OT-0001');
    expect(q1.draft.status).toBe('lost');
    expect(q1.draft.lossReason).toBe('price');
    expect(q1.draft.businessUnit).toBe('cctv');
    expect(q1.draft.solution).toBe('fire_suppression');
    expect(q1.draft.client.email).toBe('');
    expect(q1.draft.terms.paymentMode).toBe('credit');
    expect(q1.draft.pricing.method).toBe('aiu');
    expect(q1.draft.items[0]).toMatchObject({
      quantity: 3,
      unitPrice: 120,
      currency: 'USD',
      applyImportCost: true,
      salePriceOverride: null,
    });
    expect(q1.draft.staff[0]!.overtime.extraDay).toBe(0);
    expect(q1.draft.closure.legacyActualCost).toBe(1500000);
    expect(q1.attachments).toHaveLength(1);

    const q2 = quotes[1]!;
    expect(q2.draft.status).toBe('won');
    expect(q2.draft.staff.length).toBeGreaterThan(0);
  });
});
