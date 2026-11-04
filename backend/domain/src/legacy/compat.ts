/**
 * REEMPLAZO TEMPORAL. El archivo original nunca se subió al repositorio (lo ignoraba la regla
 * `legacy/` del .gitignore). Borrar este archivo cuando llegue el de Diego.
 *
 * El original quita los campos de licitación/APU retirados de las cotizaciones guardadas. Aquí se
 * devuelven los datos tal cual: en una base de datos nueva no hay cotizaciones con esos campos.
 */
export function normalizeRetiredBidFields(raw: unknown): unknown {
  return raw;
}
