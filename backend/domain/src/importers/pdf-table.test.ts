import { describe, expect, it } from 'vitest';
import { parsePdfTable, type PdfFragment } from './pdf-table';

const f = (x: number, y: number, str: string): PdfFragment => ({ x, y, str });

/** Imita una cotización de proveedor: filas partidas en varias líneas y prefijo "COP". */
const page: PdfFragment[] = [
  f(207, 713, 'Resolución DIAN 011001 del 17 de Diciembre de 2013'),
  f(523, 708, 'Válido Hasta:'),
  f(559, 708, '02/11/2026'),
  f(487, 500, 'Valor'),
  f(64, 494, 'Referencia'),
  f(211, 494, 'Descripción'),
  f(357, 494, 'Marca'),
  f(401, 494, 'Cantidad'),
  f(543, 494, 'Valor Total'),
  f(484, 492, 'Unitario'),
  // Fila 1: descripción en dos renglones y valor unitario en otra línea.
  f(486, 469, 'COP'),
  f(118, 468, 'FACP, hasta 1000 pts, 4 lazos inteligentes'),
  f(29, 466, '1'),
  f(62, 465, 'VS4-G-SP'),
  f(411, 465, '1'),
  f(538, 465, 'COP 2,723,770.26'),
  f(350, 464, 'EDWARDS'),
  f(118, 461, 'NAC, español'),
  f(475, 461, '2,723,770.26'),
  // Fila 2: todo en una línea.
  f(29, 441, '2'),
  f(65, 440, 'KB1270'),
  f(119, 440, 'Batería 12 V - 7Ah'),
  f(356, 440, 'KAISE'),
  f(411, 440, '2'),
  f(471, 440, 'COP 47,763.54'),
  f(547, 440, 'COP 95,527.08'),
  // Fila 3: sin valor unitario, se deduce del total.
  f(29, 420, '3'),
  f(66, 420, 'KI-OSD'),
  f(119, 420, 'Detector de humo óptico'),
  f(409, 420, '26'),
  f(538, 420, 'COP 2,591,316.00'),
  f(457, 380, 'Sub Total:'),
  f(540, 380, 'COP 5,410,613.34'),
];

describe('parsePdfTable', () => {
  it('lee cada fila por columnas e ignora el encabezado y los totales', () => {
    const rows = parsePdfTable([page])!;
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      description: 'FACP, hasta 1000 pts, 4 lazos inteligentes NAC, español (Ref. VS4-G-SP)',
      quantity: 1,
      unitPrice: 2_723_770.26,
      currency: 'COP',
    });
    expect(rows[1]).toMatchObject({ description: 'Batería 12 V - 7Ah (Ref. KB1270)', quantity: 2, unitPrice: 47_763.54 });
    expect(rows[2]).toMatchObject({ quantity: 26, unitPrice: 99_666, currency: 'COP' });
  });

  it('devuelve null si no hay encabezado de tabla', () => {
    expect(parsePdfTable([[f(100, 500, 'Detector de humo 2 50.000')]])).toBeNull();
  });
});
