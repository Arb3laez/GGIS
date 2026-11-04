import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  blankItem,
  matchImportedRows,
  supplierPriceFor,
  type ImportedRow,
  type QuoteItem,
} from '@ggis/domain';
import { importsApi, keys, useImportCapabilities } from '../../../api/queries';
import { errorMessage, useToast } from '../../../shared/feedback';
import { formatPrice, NumberInput } from '../../../shared/inputs';
import { useDraft, useEdit, useEditor } from '../store';

/** matchId: ítem de la cotización que esta fila actualiza (null = se agrega como nuevo). */
type PreviewRow = ImportedRow & { selected: boolean; matchId: string | null };

/**
 * Importar ítems desde Excel/CSV, PDF/imagen (con IA en el servidor) o filas pegadas.
 * Siempre muestra una previsualización editable antes de agregarlos. Si la cotización ya tiene
 * ítems (p. ej. la lista de cantidades del cliente), cada fila del proveedor se relaciona con el
 * ítem que se le parece: ese ítem toma el precio y conserva su cantidad; lo demás se agrega.
 */
export function ImportPanel() {
  const edit = useEdit();
  const draftItems = useDraft().items;
  const quoteId = useEditor((s) => s.quoteId);
  const notify = useToast();
  const qc = useQueryClient();
  const caps = useImportCapabilities();
  const sheetInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [preview, setPreview] = useState<PreviewRow[]>([]);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [replaceDescription, setReplaceDescription] = useState(false);

  async function run(task: () => Promise<{ rows: ImportedRow[]; message: string }>) {
    setBusy(true);
    setStatus('Leyendo…');
    try {
      const res = await task();
      const matches = matchImportedRows(useEditor.getState().draft.items, res.rows);
      setPreview(res.rows.map((r, i) => ({ ...r, selected: true, matchId: matches[i] ?? null })));
      setStatus(res.message);
    } catch (err) {
      setStatus('');
      notify(errorMessage(err), true);
    } finally {
      setBusy(false);
    }
  }

  function confirmImport() {
    const rows = preview.filter((r) => r.selected && r.description.trim());
    let updated = 0;
    edit((x) => {
      const added: QuoteItem[] = [];
      for (const r of rows) {
        const target = r.matchId ? x.items.find((it) => it.id === r.matchId) : undefined;
        if (target) {
          // Mismo producto: toma el precio del proveedor y conserva la cantidad de la cotización.
          const p = supplierPriceFor(target, r);
          target.unitPrice = p.unitPrice;
          target.currency = p.currency;
          target.unit = p.unit;
          if (replaceDescription) target.description = r.description;
          updated++;
        } else {
          added.push({
            ...blankItem(r.description, r.unit || 'UN'),
            quantity: r.quantity,
            currency: r.currency,
            unitPrice: r.unitPrice,
          });
        }
      }
      const onlyBlank = x.items.length === 1 && !x.items[0]!.description.trim();
      x.items = onlyBlank ? added : [...x.items, ...added];
    });
    setPreview([]);
    setStatus(
      updated
        ? `Se actualizó el precio de ${updated} ítems y se agregaron ${rows.length - updated} nuevos.`
        : `Se importaron ${rows.length} ítems.`,
    );
  }

  const matchedIds = new Set(preview.map((r) => r.matchId).filter(Boolean));
  const shortDesc = (it: QuoteItem) =>
    it.description.length > 60 ? `${it.description.slice(0, 60)}…` : it.description;

  const setRow = (i: number, patch: Partial<PreviewRow>) =>
    setPreview((p) => p.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <div style={{ marginBottom: 14 }}>
      <div className="filters">
        <button type="button" className="small" disabled={busy} onClick={() => sheetInput.current?.click()}>
          Cargar Excel / CSV
        </button>
        <button
          type="button"
          className="small"
          disabled={busy}
          onClick={() => docInput.current?.click()}
          title={
            caps.data?.ai
              ? 'Se lee con IA en el servidor'
              : 'La IA no está configurada: se lee el texto del PDF'
          }
        >
          Adjuntar PDF o imagen{caps.data?.ai ? ' (IA)' : ''}
        </button>
        <button type="button" className="small" disabled={busy} onClick={() => setPasteOpen((o) => !o)}>
          Pegar filas copiadas
        </button>
        <span className="hint" aria-live="polite">
          {status}
        </span>
        <input
          ref={sheetInput}
          type="file"
          hidden
          accept=".xlsx,.xls,.csv"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void run(() => importsApi.spreadsheet(f));
          }}
        />
        <input
          ref={docInput}
          type="file"
          hidden
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (!quoteId)
              notify(
                'Guarda la cotización para que el documento quede adjunto. Por ahora solo se leerán los ítems.',
              );
            void run(async () => {
              const res = await importsApi.document(f, quoteId);
              if (res.attachment && quoteId)
                void qc.invalidateQueries({ queryKey: keys.attachments(quoteId) });
              return res;
            });
          }}
        />
      </div>

      {pasteOpen ? (
        <div style={{ marginBottom: 12 }}>
          <div className="hint">
            Una fila por línea: Descripción, Cantidad, Precio unitario (separadas por tabulación o coma).
          </div>
          <textarea
            className="input"
            rows={5}
            style={{ fontFamily: 'var(--mono)', fontSize: 12.5 }}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Cámara bala IP\t10\t183200\nGrabador NVR\t1\t1070802'}
          />
          <div className="filters" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="small primary"
              disabled={!pasteText.trim() || busy}
              onClick={() =>
                void run(() => importsApi.text(pasteText)).then(() => {
                  setPasteOpen(false);
                  setPasteText('');
                })
              }
            >
              Leer filas
            </button>
            <button type="button" className="small" onClick={() => setPasteOpen(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {preview.length > 0 ? (
        <div className="preview-box">
          <div className="filters" style={{ justifyContent: 'space-between' }}>
            <b style={{ fontSize: 13, color: 'var(--navy)' }}>
              Ítems detectados — revisa y corrige antes de importar
            </b>
            <span style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="small primary" onClick={confirmImport}>
                Importar seleccionados
              </button>
              <button type="button" className="small" onClick={() => setPreview([])}>
                Cancelar
              </button>
            </span>
          </div>
          {matchedIds.size > 0 ? (
            <div className="hint" style={{ margin: '4px 0 8px' }}>
              {matchedIds.size} filas se relacionaron con ítems que ya tiene la cotización: esos ítems toman
              el precio del proveedor y conservan su cantidad. Las filas «Nuevo ítem» se agregan.{' '}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="checkbox"
                  checked={replaceDescription}
                  onChange={(e) => setReplaceDescription(e.target.checked)}
                />
                Usar también la descripción del proveedor
              </label>
            </div>
          ) : null}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th className="col-xs" />
                  <th>Descripción</th>
                  <th className="col-xs">Und.</th>
                  <th className="col-sm">Cant.</th>
                  <th className="col-sm">Moneda</th>
                  <th className="col-md">Precio unit.</th>
                  {draftItems.some((it) => it.description.trim()) ? <th>Relacionar con</th> : null}
                </tr>
              </thead>
              <tbody>
                {preview.map((r, i) => {
                  const target = r.matchId ? draftItems.find((it) => it.id === r.matchId) : undefined;
                  const converted = target ? supplierPriceFor(target, r) : null;
                  return (
                    <tr key={i}>
                      <td className="col-center">
                        <input
                          type="checkbox"
                          checked={r.selected}
                          aria-label="Importar fila"
                          onChange={(e) => setRow(i, { selected: e.target.checked })}
                        />
                      </td>
                      <td>
                        <input
                          className="cell"
                          value={r.description}
                          onChange={(e) => setRow(i, { description: e.target.value })}
                        />
                        {r.note ? <div className="hint">↳ {r.note}</div> : null}
                      </td>
                      <td>
                        <input
                          className="cell"
                          value={r.unit}
                          onChange={(e) => setRow(i, { unit: e.target.value })}
                        />
                      </td>
                      <td>
                        <NumberInput value={r.quantity} onChange={(n) => setRow(i, { quantity: n ?? 0 })} />
                        {target ? (
                          <div className="hint" title="La cantidad del ítem de la cotización no cambia">
                            queda {target.quantity} {converted?.unit || target.unit}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <select
                          className="cell"
                          value={r.currency}
                          onChange={(e) => setRow(i, { currency: e.target.value as 'COP' | 'USD' })}
                        >
                          <option value="COP">COP</option>
                          <option value="USD">USD</option>
                        </select>
                      </td>
                      <td>
                        <NumberInput
                          key={r.currency /* se vuelve a formatear al cambiar la moneda */}
                          value={r.unitPrice}
                          ariaLabel="Precio unitario"
                          format={(n) => formatPrice(n, r.currency)}
                          onChange={(n) => setRow(i, { unitPrice: n ?? 0 })}
                        />
                        {converted?.note ? (
                          <div className="hint">
                            ↳ {formatPrice(converted.unitPrice, converted.currency)}/ML
                          </div>
                        ) : null}
                      </td>
                      {draftItems.some((it) => it.description.trim()) ? (
                        <td>
                          <select
                            className="cell"
                            style={{ minWidth: 200 }}
                            aria-label="Ítem de la cotización que actualiza"
                            value={r.matchId ?? ''}
                            onChange={(e) => setRow(i, { matchId: e.target.value || null })}
                          >
                            <option value="">➕ Nuevo ítem</option>
                            {draftItems
                              .filter((it) => it.description.trim())
                              .map((it) => (
                                <option
                                  key={it.id}
                                  value={it.id}
                                  disabled={it.id !== r.matchId && matchedIds.has(it.id)}
                                >
                                  ↻ {shortDesc(it)}
                                </option>
                              ))}
                          </select>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
