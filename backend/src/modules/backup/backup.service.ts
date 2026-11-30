import { z } from 'zod';
import {
  fromLegacyBackup,
  isLegacyBackup,
  normalizeRetiredBidFields,
  quoteDraftSchema,
  type BackupImportResult,
  type Quote,
} from '@ggis/domain';
import { badRequest } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import type { AttachmentsService } from '../attachments/attachments.service';
import type { QuotesService } from '../quotes/quotes.service';

export const BACKUP_FORMAT = 'ggis-cotizador';
const BACKUP_VERSION = 2;

const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string(),
  // Cada cotización se valida por separado: una con un dato desconocido no tumba todo el respaldo.
  quotes: z.array(z.unknown()),
});
const backupQuoteSchema = quoteDraftSchema.extend({ number: z.string().max(40) }).passthrough();

/** Primer problema de validación en palabras (campo y motivo), sin mostrar datos del cliente. */
function firstIssue(err: z.ZodError): string {
  const i = err.issues[0];
  if (!i) return 'datos no válidos';
  const field = i.path.filter((p) => typeof p === 'string').join('.') || 'cotización';
  return i.code === 'invalid_enum_value'
    ? `"${field}" tiene un valor desconocido (${String(i.received)})`
    : `"${field}" no es válido`;
}

/**
 * Respaldo e importación. Acepta:
 *  - el respaldo de esta versión ({ format: "ggis-cotizador", version: 2 })
 *  - el respaldo del cotizador de un solo archivo v40–v68 ({ index, quotes })
 * Las cotizaciones importadas conservan su número si está libre; si no, reciben uno nuevo.
 */
export class BackupService {
  constructor(
    private readonly quotes: QuotesService,
    private readonly attachments: AttachmentsService,
    private readonly log: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  export() {
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: this.now().toISOString(),
      quotes: this.quotes.exportAll(),
    } satisfies { format: string; version: number; exportedAt: string; quotes: Quote[] };
  }

  import(raw: Buffer): BackupImportResult {
    let data: unknown;
    try {
      data = JSON.parse(raw.toString('utf8'));
    } catch {
      throw badRequest('El archivo no es un JSON válido.');
    }
    if (isLegacyBackup(data)) return this.importLegacy(data);

    const parsed = backupSchema.safeParse(normalizeBackup(data));
    if (!parsed.success) throw badRequest('El archivo no es un respaldo reconocido del cotizador.');
    // Fusión: agrega lo que falta, actualiza lo que cambió y no duplica lo que ya está.
    const count = { added: 0, updated: 0, unchanged: 0, kept: 0, invalid: 0 };
    const warnings: string[] = [];
    for (const [i, rawQuote] of parsed.data.quotes.entries()) {
      const one = backupQuoteSchema.safeParse(rawQuote);
      if (!one.success) {
        count.invalid++;
        const num = (rawQuote as { number?: unknown } | null)?.number;
        warnings.push(
          `${typeof num === 'string' ? num : `Cotización #${i + 1}`}: no se importó porque ${firstIssue(one.error)}.`,
        );
        continue;
      }
      const q = one.data;
      const draft = quoteDraftSchema.parse(q);
      const meta = q as { id?: unknown; createdAt?: unknown; updatedAt?: unknown };
      const r = this.quotes.mergeFromBackup({
        number: q.number,
        draft,
        ...(typeof meta.id === 'string' ? { id: meta.id } : {}),
        ...(typeof meta.createdAt === 'string' ? { createdAt: meta.createdAt } : {}),
        ...(typeof meta.updatedAt === 'string' ? { updatedAt: meta.updatedAt } : {}),
      });
      count[r.result]++;
      if (r.result === 'added' && r.number !== q.number)
        warnings.push(`${q.number} es otra cotización con ese número ya usado: se agregó como ${r.number}.`);
      if (r.result === 'kept')
        warnings.push(
          `${q.number}: la versión del cotizador es más reciente que la del respaldo; no se cambió.`,
        );
    }
    return {
      imported: count.added,
      updated: count.updated,
      unchanged: count.unchanged,
      skipped: count.kept + count.invalid,
      attachments: 0,
      warnings,
    };
  }

  private importLegacy(data: unknown): BackupImportResult {
    const { quotes, warnings } = fromLegacyBackup(data);
    let attachments = 0;
    for (const lq of quotes) {
      const created = this.quotes.create(lq.draft, { number: lq.legacyNumber });
      if (created.number !== lq.legacyNumber) {
        warnings.push(`${lq.legacyNumber} ya existía: se importó como ${created.number}.`);
      }
      for (const a of lq.attachments) {
        const match = /^data:[^;]+;base64,(.+)$/s.exec(a.dataUrl);
        if (!match) continue;
        try {
          this.attachments.add(created.id, a.fileName, Buffer.from(match[1]!, 'base64'));
          attachments++;
        } catch (err) {
          this.log.warn({ quote: created.number, err: (err as Error).message }, 'Adjunto legado omitido');
          warnings.push(`${created.number}: el adjunto "${a.fileName}" no se pudo importar.`);
        }
      }
    }
    const skipped = warnings.filter((w) => w.includes('se omitió')).length;
    return { imported: quotes.length, skipped, attachments, warnings };
  }
}

/** Respaldo nuevo que todavía trae datos de licitación/APU: se normaliza antes de validar. */
function normalizeBackup(data: unknown): unknown {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
  const backup = data as Record<string, unknown>;
  if (!Array.isArray(backup.quotes)) return data;
  return { ...backup, quotes: backup.quotes.map(normalizeRetiredBidFields) };
}
