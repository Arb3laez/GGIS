/**
 * Compatibilidad con cotizaciones guardadas antes de retirar la función de licitación / APU.
 *
 * Las cotizaciones que usaban el método `aiu_bid` (precio unitario = costo directo) pasan a `aiu`,
 * que conserva la estructura A + I + U + IVA sobre la U. Los campos `bid`, `supplies`, `apuParams`,
 * `apu` y `subcontractorUnitPrice` se descartan: ya no existen en el modelo.
 *
 * Se aplica al leer de la base, al importar respaldos y al recuperar el borrador local, para que
 * una cotización vieja siga abriendo y se pueda volver a guardar ya normalizada.
 */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

export function normalizeRetiredBidFields(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  const draft: Obj = { ...raw };
  delete draft.bid;
  delete draft.supplies;
  delete draft.apuParams;

  if (isObj(draft.pricing)) {
    const pricing: Obj = { ...draft.pricing };
    if (pricing.method === 'aiu_bid') pricing.method = 'aiu';
    draft.pricing = pricing;
  }

  if (Array.isArray(draft.items)) {
    draft.items = draft.items.map((item) => {
      if (!isObj(item)) return item;
      const clean: Obj = { ...item };
      delete clean.apu;
      delete clean.subcontractorUnitPrice;
      return clean;
    });
  }

  return draft;
}
