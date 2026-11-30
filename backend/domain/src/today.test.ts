import { describe, expect, it } from 'vitest';
import { createEmptyDraft, todayIso } from './factories';

describe('«hoy» es el día en Colombia, no en hora universal', () => {
  it('a las 7:00 p. m. o después en Colombia sigue siendo el mismo día', () => {
    // 2026-12-01 00:30 UTC = 2026-11-30 7:30 p. m. en Bogotá (UTC−5)
    expect(todayIso(new Date('2026-12-01T00:30:00Z'))).toBe('2026-11-30');
    // 2026-12-01 04:59 UTC = 2026-11-30 11:59 p. m. en Bogotá
    expect(todayIso(new Date('2026-12-01T04:59:00Z'))).toBe('2026-11-30');
  });

  it('cambia de día a la medianoche de Colombia', () => {
    // 2026-12-01 05:00 UTC = 2026-12-01 12:00 a. m. en Bogotá
    expect(todayIso(new Date('2026-12-01T05:00:00Z'))).toBe('2026-12-01');
    expect(todayIso(new Date('2026-12-01T15:00:00Z'))).toBe('2026-12-01');
  });

  it('la fecha de una cotización nueva hecha de noche es la de ese día', () => {
    expect(createEmptyDraft(new Date('2026-12-01T01:00:00Z')).issueDate).toBe('2026-11-30');
  });

  it('el formato es siempre AAAA-MM-DD', () => {
    expect(todayIso(new Date('2026-01-05T12:00:00Z'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(todayIso(new Date('2026-01-05T12:00:00Z'))).toBe('2026-01-05');
  });
});
