import { describe, expect, it } from 'vitest';
import { LOGIN_PATH, safeNext } from './redirect';

describe('destino después del login', () => {
  it('vuelve a la página interna que se había pedido', () => {
    expect(safeNext('/quotes/abc?x=1#items')).toBe('/quotes/abc?x=1#items');
    expect(safeNext('/settings')).toBe('/settings');
  });

  it('sin destino, o con uno vacío, va al Resumen', () => {
    expect(safeNext(null)).toBe('/');
    expect(safeNext('')).toBe('/');
  });

  it('nunca redirige a otro sitio (enlaces manipulados)', () => {
    expect(safeNext('https://otro-sitio.example')).toBe('/');
    expect(safeNext('//otro-sitio.example')).toBe('/');
    expect(safeNext('/\\otro-sitio.example')).toBe('/');
    expect(safeNext('javascript:alert(1)')).toBe('/');
  });

  it('no vuelve al propio login', () => {
    expect(safeNext(LOGIN_PATH)).toBe('/');
    expect(safeNext(`${LOGIN_PATH}?next=/quotes`)).toBe('/');
  });
});
