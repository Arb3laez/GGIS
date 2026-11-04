import { describe, expect, it } from 'vitest';
import { blankItem } from '../factories';
import type { ImportedRow } from '../schemas';
import { matchImportedRows, supplierPriceFor } from './match';
import { pipeAwareRow } from './parse';

/** Lista de cantidades del cliente (sin precios). */
const client = [
  ['Panel de control de alarmas de incendios Inteligente 250 puntos(FACP); 4 Nacs, fuente de 10A', 'UND', 1],
  ['Suministro, Transporte Detectores puntuales fotoelectricos direccionables', 'UND', 26],
  ['Bases detectores', 'UND', 26],
  ['Detectores puntuales monitoreados referencia wif0190', 'UND', 187],
  ['Estaciones Manuales de Alarma direccionales doble accion', 'UND', 11],
  ['Suministro, Transporte BOCINA Strobe only, 24V 15cd - 110cd de techo', 'UND', 23],
  ['Modulos de Control direccionables', 'UND', 5],
  ['Modulos de Monitoreo direccionables', 'UND', 14],
  ['Tuberia EMT 1/2" con conectores', 'ML', 400],
  ['Caja en cruz 4 x 2', 'UND', 60],
  ['Soportes para tuberia 1/2"', 'UND', 280],
  ['Cable FPLR blindado 2 x 18', 'ML', 300],
  ['Cable FPLR blindado 2 x 16', 'UND', 500],
].map(([d, u, q]) => ({ ...blankItem(d as string, u as string), quantity: q as number }));

const row = (description: string, quantity: number, unitPrice: number): ImportedRow =>
  pipeAwareRow(description, quantity, unitPrice, 'COP');

const byDesc = (text: string) => client.find((c) => c.description.startsWith(text))!.id;

describe('matchImportedRows', () => {
  it('relaciona cada producto del proveedor con el ítem del cliente que se le parece', () => {
    const rows = [
      row('FACP, hasta 1000 pts, 4 lazos inteligentes, 125 det/125 mod/lazo (Ref. VS4-G-SP)', 1, 2_723_770),
      row('Batería 12 V - 7Ah (Ref. KB1270)', 2, 47_763),
      row('Detector de humo óptico inteligente multicriterio Kidde (Ref. KI-OSD)', 26, 99_666),
      row('Base para detector estándar (Ref. KI-SB)', 26, 10_989),
      row('Estación manual de alarma de fuego de doble acción para paneles VS', 11, 128_266),
      row('Sirena-Estrobo de muro con Base, 15-110cd, Rojo, marcada FUEGO', 23, 171_360),
      row('Módulo de una entrada para paneles VS o VM (Ref. GSA-CT1)', 14, 76_386),
      row('Modulo de control de una salida clase B (Ref. GSA-CC1)', 5, 114_590),
      row('305 metros de cable, 18 AWG, 2 conductores, tipo FPLR', 1, 502_145),
      row('305 metros de cable, 16 AWG, 2 conductores, tipo FPLR', 2, 700_000),
    ];
    expect(matchImportedRows(client, rows)).toEqual([
      byDesc('Panel'),
      null, // la batería no está en la lista del cliente: se agrega
      byDesc('Suministro, Transporte Detectores'),
      byDesc('Bases'),
      byDesc('Estaciones'),
      byDesc('Suministro, Transporte BOCINA'),
      byDesc('Modulos de Monitoreo'),
      byDesc('Modulos de Control'),
      byDesc('Cable FPLR blindado 2 x 18'),
      byDesc('Cable FPLR blindado 2 x 16'),
    ]);
  });

  it('distingue por medidas y no relaciona accesorios con la tubería', () => {
    const rows = [
      row('[1301-160404] ADAPTADOR 1/2" EMT ACERO UL', 2, 881),
      row('[1502-140016] CAJA OCTAGONAL GALVANIZADA C20', 1, 1_697),
      row('[1502-140009] CAJA 2X4 GALVANIZADA RECTANGULAR C20', 1, 1_641),
      row('[1402-40330] GRAPA 1/2" CONDUIT DOBLE ALA GALVANIZADA', 4, 219),
    ];
    expect(matchImportedRows(client, rows)).toEqual([
      null,
      null,
      byDesc('Caja en cruz'),
      byDesc('Soportes'),
    ]);
  });

  it('no relaciona filas sin precio', () => {
    expect(matchImportedRows(client, [row('Bases detectores', 26, 0)])).toEqual([null]);
  });
});

describe('cable por rollo', () => {
  it('se importa en ML con precio por metro', () => {
    expect(row('305 metros de cable, 18 AWG, 2 conductores, tipo FPLR', 2, 502_145)).toMatchObject({
      unit: 'ML',
      quantity: 610,
      unitPrice: 1_646,
    });
  });

  it('un accesorio de coraza no se vuelve ML', () => {
    expect(row('CONECTOR RECTO 1/2" LT P/CORAZA', 1, 2_119).unit).toBe('UN');
  });

  it('el ítem relacionado pasa a ML y conserva su cantidad', () => {
    const item = client.find((c) => c.description.endsWith('2 x 16'))!;
    const p = supplierPriceFor(item, row('305 metros de cable, 16 AWG, 2 conductores', 2, 700_000));
    expect(p).toMatchObject({ unit: 'ML', unitPrice: 2_295 });
  });
});
