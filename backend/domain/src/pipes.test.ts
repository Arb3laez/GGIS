import { describe, expect, it } from 'vitest';
import { blankItem, createEmptyDraft } from './factories';
import { computeQuote } from './pricing/engine';
import { PIPE_LENGTHS, pipeLengthLabel, pipePieces, pipePiecesExact, pipePriceLength } from './pipes';

describe('tubería', () => {
  it('lista las longitudes comerciales', () => {
    expect(PIPE_LENGTHS).toEqual([6, 5.8, 3, 2, 1]);
  });

  it('calcula los tubos redondeando hacia arriba', () => {
    expect(pipePieces(60, 6)).toBe(10);
    expect(pipePieces(60, 5.8)).toBe(11);
    expect(pipePieces(5.8, 5.8)).toBe(1);
    expect(pipePieces(0, 6)).toBe(0);
    expect(pipePieces(10, null)).toBe(0);
  });

  it('etiqueta las longitudes con decimales', () => {
    expect(pipeLengthLabel(6)).toBe('6 m');
    expect(pipeLengthLabel(5.8)).toBe('5,8 m');
    expect(pipeLengthLabel(3)).toBe('3,0 m');
    expect(pipeLengthLabel(2)).toBe('2,0 m');
    expect(pipeLengthLabel(1)).toBe('1,0 m');
  });

  it('calcula el equivalente exacto, que puede ser decimal', () => {
    expect(pipePiecesExact(60, 6)).toBe(10);
    expect(pipePiecesExact(60, 5.8)).toBeCloseTo(10.3448, 4);
    expect(pipePiecesExact(5.8, 5.8)).toBeCloseTo(1, 9);
    expect(pipePiecesExact(10, null)).toBe(0);
  });
});

describe('precio de tubería por tubo', () => {
  const draft = () => {
    const d = createEmptyDraft();
    d.items = [
      {
        ...blankItem(),
        description: 'Suministro e instalación tubería EMT 3/4',
        unit: 'ML',
        quantity: 190,
        unitPrice: 90_200,
        pipeLengthM: 5.8,
        pipePricePerTube: true,
      },
    ];
    return d;
  };

  it('divide el precio del tubo entre su longitud y lo multiplica por los ML', () => {
    const b = computeQuote(draft()).items[0]!;
    expect(b.unitMaterialCost).toBeCloseTo(90_200 / 5.8, 6);
    expect(computeQuote(draft()).totals.materials).toBeCloseTo((90_200 / 5.8) * 190, 4);
  });

  it('sin longitud de tubo el precio sigue siendo por ML', () => {
    const d = draft();
    d.items[0]!.pipeLengthM = null;
    expect(computeQuote(d).items[0]!.unitMaterialCost).toBe(90_200);
  });

  it('sin marcar precio por tubo el precio sigue siendo por ML', () => {
    const d = draft();
    d.items[0]!.pipePricePerTube = false;
    expect(computeQuote(d).items[0]!.unitMaterialCost).toBe(90_200);
  });

  it('aplica a cualquier ítem en ML', () => {
    expect(pipePriceLength({ unit: 'ML', description: 'Tubería EMT', pipeLengthM: 6, pipePricePerTube: true })).toBe(6);
    expect(pipePriceLength({ unit: 'UN', description: 'Tubería EMT', pipeLengthM: 6, pipePricePerTube: true })).toBeNull();
    expect(pipePriceLength({ unit: 'ML', description: 'Sch 10 AC 1 1/4', pipeLengthM: 6, pipePricePerTube: true })).toBe(6);
  });
});
