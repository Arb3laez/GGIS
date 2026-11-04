import type { Currency } from '../constants';
import type { ImportedRow, QuoteItem } from '../schemas';
import { parseNumber } from './parse';

/**
 * Relaciona los ítems de una cotización de proveedor con los ítems que ya tiene la cotización
 * (por ejemplo, la lista de cantidades del cliente). Compara por descripción: el tipo de producto
 * (la primera palabra con significado), las medidas y el resto de palabras.
 */

/** Palabras que no dicen qué producto es. */
const FILLER = new Set(
  'suministro transporte instalacion montaje de del la las el los y e con para tipo und un una por en a al sistema equipo only metro mts mt m ml rollo x sin incluye'.split(
    ' ',
  ),
);

/** Sinónimos del negocio (ya en singular y sin tildes). */
const SYNONYMS: Record<string, string> = {
  bocina: 'sirena',
  strobe: 'sirena',
  estrobo: 'sirena',
  horn: 'sirena',
  facp: 'panel',
  central: 'panel',
  tubo: 'tuberia',
  grapa: 'soporte',
  abrazadera: 'soporte',
  entrada: 'monitoreo',
  monitor: 'monitoreo',
  salida: 'control',
  fotoelectrico: 'optico',
  inteligente: 'direccionable',
  direccional: 'direccionable',
};

/** Singular simple: "detectores" → "detector", "soportes" → "soporte", "cables" → "cable". */
function stem(t: string): string {
  let s = t;
  if (s.length > 5 && /[aeiou][rlndzj]es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 4 && s.endsWith('s')) s = s.slice(0, -1);
  return SYNONYMS[s] ?? s;
}

interface Profile {
  head: string;
  words: Set<string>;
  numbers: Set<string>;
}

function profile(description: string): Profile {
  const text = description
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\[[^\]]*\]/g, ' ') // códigos del proveedor entre corchetes
    .replace(/(\d)\s*x\s*(\d)/g, '$1 $2'); // "2x4" y "4 x 2" → mismas medidas
  const tokens = text.split(/[^a-z0-9]+/).filter(Boolean);
  const words = new Set<string>();
  const numbers = new Set<string>();
  let head = '';
  for (const t of tokens) {
    if (/^\d+$/.test(t)) {
      numbers.add(String(Number(t)));
      continue;
    }
    const s = stem(t);
    if (FILLER.has(t) || FILLER.has(s) || s.length < 2) continue;
    words.add(s);
    if (!head && !/\d/.test(s)) head = s;
  }
  return { head, words, numbers };
}

function similarity(item: Profile, row: Profile): number {
  if (!item.head || item.head !== row.head) return 0;
  // Si ambos traen medidas y no comparten ninguna, son productos distintos (2x4 vs 4x4…).
  const sharedNums = [...item.numbers].filter((n) => row.numbers.has(n)).length;
  if (item.numbers.size && row.numbers.size && !sharedNums) return 0;
  const sharedWords = [...item.words].filter((w) => row.words.has(w)).length;
  const dice = (2 * sharedWords) / (item.words.size + row.words.size || 1);
  const nums = item.numbers.size ? sharedNums / item.numbers.size : 0.5;
  return 0.5 + 0.3 * dice + 0.2 * nums;
}

/**
 * Para cada fila importada, el id del ítem existente con el que se relaciona (o null = nuevo).
 * Solo se relacionan filas con precio; cada ítem existente se usa una sola vez.
 */
export function matchImportedRows(items: QuoteItem[], rows: ImportedRow[]): Array<string | null> {
  const itemProfiles = items.map((it) => profile(it.description));
  const pairs: Array<{ row: number; item: number; score: number }> = [];
  rows.forEach((r, ri) => {
    if (r.unitPrice <= 0) return;
    const p = profile(r.description);
    items.forEach((it, ii) => {
      if (!it.description.trim()) return;
      let score = similarity(itemProfiles[ii]!, p);
      if (score <= 0) return;
      if (it.quantity > 0 && it.quantity === r.quantity) score += 0.1;
      if (it.unitPrice <= 0) score += 0.05; // preferir ítems que aún no tienen precio
      pairs.push({ row: ri, item: ii, score });
    });
  });
  pairs.sort((a, b) => b.score - a.score);
  const result: Array<string | null> = rows.map(() => null);
  const used = new Set<number>();
  for (const p of pairs) {
    if (result[p.row] !== null || used.has(p.item)) continue;
    result[p.row] = items[p.item]!.id;
    used.add(p.item);
  }
  return result;
}

/**
 * Precio que toma un ítem existente a partir de la fila del proveedor. La cantidad del ítem no
 * cambia. Si el proveedor vende por rollo o tramo ("305 metros de cable") y el ítem es de cable,
 * tubería o coraza, el precio se pasa a precio por ML.
 */
export function supplierPriceFor(
  item: Pick<QuoteItem, 'description' | 'unit'>,
  row: ImportedRow,
): { unitPrice: number; currency: Currency; unit: string; note?: string } {
  const base = { unitPrice: row.unitPrice, currency: row.currency, unit: item.unit };
  // El proveedor ya lo trae por ML: el ítem pasa a ML para que cantidad y precio concuerden.
  if (row.unit.trim().toUpperCase() === 'ML') return { ...base, unit: 'ML' };
  const linear = /cable|tuber|tubo|coraza|conduit|fplr|utp/i.test(`${item.description} ${row.description}`);
  const len = row.description.match(/(\d+[.,]?\d*)\s*(metros|mts|mt|m)\b/i);
  const meters = len ? parseNumber(len[1]) : 0;
  if (!linear || meters < 2) return base;
  return {
    unitPrice: Math.round((row.unitPrice / meters) * 100) / 100,
    currency: row.currency,
    unit: 'ML',
    note: `precio por rollo de ${meters} m → por ML`,
  };
}
