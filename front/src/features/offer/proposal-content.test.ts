import { describe, expect, it } from 'vitest';
import { createEmptyDraft, itemsFromTemplate, SOLUTION_UNIT, type QuoteDraft } from '@ggis/domain';
import { templateContent } from './proposal-content';

/** Cotización como la deja el selector de solución: la solución y su unidad de negocio. */
function draft(over: Partial<QuoteDraft>): QuoteDraft {
  return { ...createEmptyDraft(), ...over };
}

describe('textos de la oferta según la solución (lógica de la oferta de León)', () => {
  it('al pasar de CCTV a extinción, los párrafos son de extinción y no de CCTV', () => {
    const cctv = templateContent(
      draft({ solution: 'cctv', businessUnit: SOLUTION_UNIT.cctv, items: itemsFromTemplate('cctv') }),
    );
    const ext = templateContent(
      draft({
        solution: 'fire_suppression',
        businessUnit: SOLUTION_UNIT.fire_suppression,
        items: itemsFromTemplate('fire_suppression'),
      }),
    );
    expect(ext.needIntro).not.toBe(cctv.needIntro);
    expect(JSON.stringify(ext).toLowerCase()).not.toMatch(/c[aá]mara|cctv|videovigil|nvr/);
  });

  it('dentro de Incendios, extinción y detección usan textos distintos', () => {
    const det = templateContent(draft({ solution: 'fire_detection', businessUnit: 'fire' }));
    const ext = templateContent(draft({ solution: 'fire_suppression', businessUnit: 'fire' }));
    expect(ext.needTitle).not.toBe(det.needTitle);
  });

  it('un mantenimiento usa los textos de mantenimiento, no los de un proyecto nuevo', () => {
    const project = templateContent(
      draft({ solution: 'fire_suppression', businessUnit: 'fire', serviceType: 'supply_install' }),
    );
    const maintenance = templateContent(
      draft({ solution: 'fire_suppression', businessUnit: 'fire', serviceType: 'preventive' }),
    );
    // Mismo título, pero otro alcance, etapas y entregables.
    expect(maintenance).not.toEqual(project);
  });
});
