import { z } from 'zod';
import { addDaysIso, todayIso, type ExchangeRateInfo } from '@ggis/domain';
import { badRequest, unavailable } from '../../lib/errors';
import type { Logger } from '../../lib/logger';

/**
 * TRM del día. Fuente principal: TRM oficial certificada por la Superintendencia Financiera
 * (conjunto abierto en datos.gov.co). Respaldo: tasa de mercado de open.er-api.com.
 * Se cachea en memoria para no consultar en cada clic.
 */
const OFFICIAL_URL = 'https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1';
/** TRM oficial vigente en una fecha (la última publicada con vigencia desde ese día o antes). */
const officialOnUrl = (date: string) => {
  // Ventana de 15 días hacia atrás: la TRM se publica cada día hábil y así la consulta es rápida.
  const from = addDaysIso(date, -15);
  return `https://www.datos.gov.co/resource/32sa-8pi3.json?$where=${encodeURIComponent(
    `vigenciadesde <= '${date}T00:00:00.000' AND vigenciadesde >= '${from}T00:00:00.000'`,
  )}&$order=vigenciadesde%20DESC&$limit=1`;
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MARKET_URL = 'https://open.er-api.com/v6/latest/USD';

const officialSchema = z
  .array(z.object({ valor: z.coerce.number().positive(), vigenciadesde: z.string() }))
  .min(1);
const marketSchema = z.object({
  rates: z.object({ COP: z.number().positive() }),
  time_last_update_unix: z.number(),
});

export type FetchFn = typeof fetch;

export class ExchangeRateService {
  private cache: { value: ExchangeRateInfo; expires: number } | null = null;
  /** La TRM de una fecha pasada no cambia: se guarda sin vencimiento. */
  private readonly byDate = new Map<string, ExchangeRateInfo>();

  constructor(
    private readonly ttlMs: number,
    private readonly log: Logger,
    private readonly fetchFn: FetchFn = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async current(): Promise<ExchangeRateInfo> {
    const t = this.now().getTime();
    if (this.cache && this.cache.expires > t) return this.cache.value;
    const value = (await this.tryOfficial()) ?? (await this.tryMarket());
    if (!value) throw unavailable('No se pudo consultar la TRM. Ingrésala manualmente.');
    this.cache = { value, expires: t + this.ttlMs };
    return value;
  }

  /**
   * TRM oficial vigente en una fecha (p. ej. la de elaboración de la oferta). Solo la fuente
   * oficial: la tasa de mercado no tiene histórico.
   */
  async onDate(date: string): Promise<ExchangeRateInfo> {
    if (!ISO_DATE.test(date) || Number.isNaN(Date.parse(date)))
      throw badRequest('La fecha debe ser AAAA-MM-DD.');
    const hit = this.byDate.get(date);
    if (hit) return hit;
    try {
      const [row] = officialSchema.parse(await this.getJson(officialOnUrl(date), 12_000));
      const value: ExchangeRateInfo = {
        rate: Math.round(row!.valor * 100) / 100,
        source: 'trm-oficial',
        validOn: row!.vigenciadesde.slice(0, 10),
        fetchedAt: this.now().toISOString(),
      };
      this.byDate.set(date, value);
      return value;
    } catch (err) {
      this.log.warn({ err: (err as Error).message, date }, 'TRM oficial de la fecha no disponible');
      throw unavailable('No se pudo consultar la TRM oficial de esa fecha. Escríbela manualmente.');
    }
  }

  private async getJson(url: string, timeoutMs = 6_000): Promise<unknown> {
    const res = await this.fetchFn(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  private async tryOfficial(): Promise<ExchangeRateInfo | null> {
    try {
      const [row] = officialSchema.parse(await this.getJson(OFFICIAL_URL));
      return {
        rate: Math.round(row!.valor * 100) / 100,
        source: 'trm-oficial',
        validOn: row!.vigenciadesde.slice(0, 10),
        fetchedAt: this.now().toISOString(),
      };
    } catch (err) {
      this.log.warn(
        { err: (err as Error).message },
        'TRM oficial no disponible; se intenta la tasa de mercado',
      );
      return null;
    }
  }

  private async tryMarket(): Promise<ExchangeRateInfo | null> {
    try {
      const data = marketSchema.parse(await this.getJson(MARKET_URL));
      return {
        rate: Math.round(data.rates.COP),
        source: 'mercado',
        // Día de Colombia en que se actualizó la tasa.
        validOn: todayIso(new Date(data.time_last_update_unix * 1000)),
        fetchedAt: this.now().toISOString(),
      };
    } catch (err) {
      this.log.warn({ err: (err as Error).message }, 'Tasa de mercado no disponible');
      return null;
    }
  }
}
