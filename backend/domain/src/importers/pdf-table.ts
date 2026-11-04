import type { Currency } from '../constants';
import type { ImportedRow } from '../schemas';
import { guessCurrency, parseNumber, pipeAwareRow } from './parse';

/**
 * Lector de tablas de PDF por posición. Las cotizaciones de proveedor suelen partir cada fila en
 * varias líneas (la descripción arriba, la cantidad y los valores un poco más abajo), así que
 * leer línea por línea mezcla datos. Aquí se ubica el encabezado de la tabla y cada valor se
 * asigna a la columna que tiene encima.
 */

/** Fragmento de texto del PDF con su posición (origen abajo a la izquierda, como en PDF). */
export interface PdfFragment {
  x: number;
  y: number;
  str: string;
}

interface Columns {
  headerY: number;
  qtyX: number;
  unitX: number | null;
  totalX: number | null;
  refX: number | null;
}

/** Distancia máxima (en puntos) entre un valor y el título de su columna. */
const COLUMN_REACH = 40;
/** Separación vertical a partir de la cual empieza otra fila de la tabla. */
const ROW_GAP = 12;
/** Altura del bloque de encabezado (los títulos pueden ocupar varias líneas). */
const HEADER_SPAN = 16;

const TABLE_END = /^(sub\s*total|total\b|descuento|impuesto|iva\b|nota:)/i;
const MONEY = /^(COP|USD|US\$|\$)?\s*\d[\d.,]*$/i;
const CURRENCY_ONLY = /^(COP|USD|US\$)$/i;

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Valor numérico sin el prefijo de moneda ("COP 47,763.54" → 47763.54). */
const amount = (f: PdfFragment | undefined) =>
  f ? parseNumber(clean(f.str).replace(/^(COP|USD|US\$|\$)\s*/i, '')) : 0;

function findColumns(page: PdfFragment[]): Columns | null {
  for (const d of page.filter((f) => /descripci/i.test(f.str))) {
    const block = page.filter((f) => Math.abs(f.y - d.y) <= HEADER_SPAN && clean(f.str));
    const find = (re: RegExp) => block.find((f) => re.test(f.str));
    const qty = find(/cant/i);
    const unit = find(/unitari|precio|vr\.?\s*unit|valor\s*unit/i);
    const total = find(/total/i);
    if (!qty || (!unit && !total)) continue;
    return {
      headerY: Math.min(...block.map((f) => f.y)),
      qtyX: qty.x,
      unitX: unit?.x ?? null,
      totalX: total?.x ?? null,
      refX: find(/refer|c[oó]digo|parte/i)?.x ?? null,
    };
  }
  return null;
}

/** Agrupa los fragmentos en filas de la tabla según los saltos verticales. */
function groupRows(fragments: PdfFragment[]): PdfFragment[][] {
  const sorted = [...fragments].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: PdfFragment[][] = [];
  let last = Infinity;
  for (const f of sorted) {
    if (last - f.y > ROW_GAP || !rows.length) rows.push([]);
    rows[rows.length - 1]!.push(f);
    last = f.y;
  }
  return rows;
}

function closest(frags: PdfFragment[], x: number | null): PdfFragment | undefined {
  if (x === null) return undefined;
  let best: PdfFragment | undefined;
  for (const f of frags) {
    const d = Math.abs(f.x - x);
    if (d <= COLUMN_REACH && (!best || d < Math.abs(best.x - x))) best = f;
  }
  return best;
}

const letters = (s: string) => (s.match(/[a-zA-ZáéíóúñÁÉÍÓÚÑ]/g) ?? []).length;

function rowFromFragments(frags: PdfFragment[], cols: Columns): ImportedRow | null {
  const numeric = frags.filter((f) => MONEY.test(clean(f.str)));
  const qtyFrag = closest(numeric, cols.qtyX);
  const money = numeric.filter((f) => f !== qtyFrag);
  const totalFrag = closest(money, cols.totalX);
  const unitFrag = closest(
    money.filter((f) => f !== totalFrag),
    cols.unitX,
  );
  const qty = amount(qtyFrag);
  const total = amount(totalFrag);
  let price = amount(unitFrag);
  if (price <= 0 && total > 0 && qty > 0) price = total / qty;
  if (qty <= 0 || price <= 0) return null;

  // Descripción: el texto más largo de la fila a la izquierda de la cantidad, más sus
  // renglones de continuación alineados a la misma x.
  const texts = frags.filter(
    (f) => f.x < cols.qtyX - 10 && !MONEY.test(clean(f.str)) && letters(f.str) >= 3,
  );
  const main = texts.sort((a, b) => letters(b.str) - letters(a.str))[0];
  if (!main) return null;
  const description = clean(
    frags
      .filter((f) => Math.abs(f.x - main.x) <= 4 && !MONEY.test(clean(f.str)))
      .sort((a, b) => b.y - a.y)
      .map((f) => f.str)
      .join(' '),
  );
  if (description.length < 3) return null;

  const ref = closest(
    frags.filter((f) => f !== main && !clean(f.str).includes(' ') && clean(f.str).length >= 4),
    cols.refX,
  );
  // La referencia se omite si la descripción ya la trae (p. ej. "[1301-160404] ADAPTADOR…").
  const refText = ref ? clean(ref.str) : '';
  const full = refText && !description.includes(refText) ? `${description} (Ref. ${refText})` : description;

  const rowText = frags.map((f) => f.str).join(' ');
  const hint = frags.find((f) => CURRENCY_ONLY.test(clean(f.str)))?.str ?? rowText;
  // "$" sin "US" es peso colombiano: así no se confunden precios bajos con dólares.
  const pesos = !/US\$|USD/i.test(rowText) && frags.some((f) => /^\$/.test(clean(f.str)));
  const currency: Currency = pesos ? 'COP' : guessCurrency(price, hint);
  return pipeAwareRow(full.slice(0, 500), qty, Math.round(price * 100) / 100, currency);
}

/**
 * Lee las tablas de un PDF a partir de los fragmentos posicionados de cada página. Devuelve
 * null si no encuentra un encabezado de tabla (entonces se usa el lector por líneas).
 */
export function parsePdfTable(pages: PdfFragment[][]): ImportedRow[] | null {
  let cols: Columns | null = null;
  let found = false;
  const out: ImportedRow[] = [];
  for (const page of pages) {
    const own = findColumns(page);
    if (own) {
      cols = own;
      found = true;
    }
    if (!cols) continue;
    const top = own ? own.headerY - 1 : Infinity;
    const end = page
      .filter((f) => f.y < top && TABLE_END.test(clean(f.str)))
      .reduce((m, f) => Math.max(m, f.y), -Infinity);
    const body = page.filter((f) => f.y < top && f.y > end && clean(f.str));
    for (const row of groupRows(body)) {
      const r = rowFromFragments(row, cols);
      if (r) out.push(r);
    }
  }
  return found ? out : null;
}
