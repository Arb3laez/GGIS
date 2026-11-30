import { useMemo, useState } from 'react';
import {
  blankItem,
  formatCop,
  formatLongDate,
  isPipeItem,
  newRowId,
  PIPE_LENGTHS,
  pipePriceLength,
  pipeLengthLabel,
  pipePieces,
  pipePiecesExact,
  quoteWarnings,
  addDaysIso,
  type CatalogItem,
  type Complexity,
  type Currency,
  type QuoteItem,
} from '@ggis/domain';
import { Package } from 'lucide-react';
import { exchangeRateApi, useCatalog } from '../../../api/queries';
import { SectionTitle } from '../../../shared/SectionTitle';
import { Autocomplete, type Suggestion } from '../../../shared/gyg/gyg';
import { Alerts, errorMessage, useToast } from '../../../shared/feedback';
import {
  CellSelect,
  Checkbox,
  formatPesos,
  formatPrice,
  NumberField,
  NumberInput,
  TextField,
} from '../../../shared/inputs';
import { useBreakdown, useDraft, useEdit, useEditor } from '../store';
import { ImportPanel } from './ImportPanel';

/** Margen real del ítem frente al margen objetivo: verde si está cerca, rojo si vende a pérdida. */
const marginColor = (pct: number, target: number) =>
  pct >= target * 0.75 ? 'var(--ok)' : pct > 0 ? 'var(--warn)' : 'var(--danger)';

/** Columnas de sí/no que se pueden aplicar de una vez a todos los ítems visibles. */
type BulkBoolField = 'applyImportCost' | 'supplierVatIncluded' | 'carriesFixedLabor';

const CURRENCY_OPTIONS: Array<[Currency, string]> = [
  ['COP', 'COP'],
  ['USD', 'USD'],
];
const ITEM_COMPLEXITY_OPTIONS: Array<[Complexity, string]> = [
  ['low', 'Baja'],
  ['medium', 'Media'],
  ['high', 'Alta'],
];

export function ItemsSection() {
  const d = useDraft();
  const edit = useEdit();
  const breakdown = useBreakdown();
  const notify = useToast();
  const catalog = useCatalog();
  const [filter, setFilter] = useState('');
  const [trmStatus, setTrmStatus] = useState('');
  const [bulkLaborPct, setBulkLaborPct] = useState(35);
  /** Ítems con el campo de notas abierto (los que ya tienen notas se muestran siempre). */
  const [notesOpen, setNotesOpen] = useState<Set<string>>(new Set());

  const catalogByKey = useMemo(() => {
    const m = new Map<string, CatalogItem>();
    for (const c of catalog.data?.items ?? []) m.set(c.description.trim().toLowerCase(), c);
    return m;
  }, [catalog.data]);
  /** Sugerencias del catálogo para la descripción, con unidad y precio debajo. */
  const catalogSuggestions = useMemo<Suggestion[]>(
    () =>
      (catalog.data?.items ?? []).map((c) => ({
        value: c.description,
        meta: `${c.unit} · ${c.currency === 'USD' ? `US$ ${c.unitPrice.toLocaleString('es-CO')}` : formatCop(c.unitPrice)}`,
      })),
    [catalog.data],
  );

  const byId = useMemo(() => new Map(breakdown.items.map((b) => [b.id, b])), [breakdown.items]);
  const visible = filter
    ? d.items.filter((i) => i.description.toLowerCase().includes(filter.toLowerCase()))
    : d.items;
  const visibleIds = useMemo(() => new Set(visible.map((i) => i.id)), [visible]);
  const allOf = (key: BulkBoolField) => visible.length > 0 && visible.every((i) => i[key]);
  const toggleAll = (key: BulkBoolField) => {
    const next = !allOf(key);
    edit((x) => {
      for (const it of x.items) if (visibleIds.has(it.id)) it[key] = next;
    });
  };
  const applyLaborPct = () => {
    edit((x) => {
      for (const it of x.items) if (visibleIds.has(it.id)) it.laborPct = bulkLaborPct;
    });
  };
  const warnings = quoteWarnings(d, breakdown).filter(
    (w) => w.code.startsWith('orphan') || w.code.startsWith('labor') || w.code === 'no-billable-items',
  );
  const t = breakdown.totals;

  const editItem = (id: string, recipe: (i: QuoteItem) => void) =>
    edit((x) => {
      const it = x.items.find((i) => i.id === id);
      if (it) recipe(it);
    });

  const setDescription = (id: string, value: string) =>
    editItem(id, (it) => {
      it.description = value;
      const match = catalogByKey.get(value.trim().toLowerCase());
      if (match) {
        it.unit = match.unit;
        it.currency = match.currency;
        it.unitPrice = match.unitPrice;
        it.laborPct = match.laborPct;
      }
    });

  /**
   * Solo cuando el usuario pulsa "Actualizar TRM". La TRM de una cotización guardada nunca se
   * cambia sola: es la TRM con la que se cotizó y la que informa la oferta.
   */
  async function fetchTrm(date?: string) {
    setTrmStatus('Consultando…');
    // Se aplica solo a la cotización en la que se pulsó (si entre tanto se abrió otra, se descarta).
    const target = useEditor.getState().quoteId;
    try {
      const r = date ? await exchangeRateApi.onDate(date) : await exchangeRateApi.current();
      if (useEditor.getState().quoteId !== target) return;
      edit((x) => {
        x.exchangeRate = r.rate;
        // Con fecha pedida (la de la oferta) se guarda esa fecha: es el día en que aplicó esa TRM.
        x.exchangeRateOn = date ?? r.validOn;
        x.exchangeRateSource = r.source;
      });
      setTrmStatus('');
    } catch (err) {
      setTrmStatus('');
      notify(errorMessage(err), true);
    }
  }

  const trmInfo = d.exchangeRateOn
    ? `${d.exchangeRateSource === 'trm-oficial' ? 'TRM oficial' : d.exchangeRateSource === 'mercado' ? 'Tasa de mercado' : 'TRM escrita a mano'} del ${formatLongDate(d.exchangeRateOn)} · sale en la oferta`
    : `En la oferta sale con la fecha de la oferta (${formatLongDate(d.issueDate)}).`;
  // La TRM es de una fecha posterior a la oferta: no es la TRM con la que se cotizó.
  // Nunca se tomó la TRM (ni de la fuente ni a mano) y hay ítems en USD: se están convirtiendo con
  // el valor de relleno de una cotización nueva.
  const trmNeverTaken =
    !d.exchangeRateOn &&
    !d.exchangeRateSource &&
    d.items.some((i) => i.currency === 'USD' && i.unitPrice > 0);
  const trmAfterOffer = !!d.exchangeRateOn && d.exchangeRateOn > addDaysIso(d.issueDate, 1);

  return (
    <section className="card" id="items" aria-labelledby="items-title">
      <SectionTitle icon={<Package size={16} />} id="items-title">
        Ítems de la cotización
      </SectionTitle>
      <div className="sub">
        Precio en COP o USD (se convierte con la TRM). Cada material con precio se guarda en el catálogo: al
        escribir su nombre se autocompletan precio, moneda, unidad y % de M.O. En ítems con unidad ML
        (tubería) puedes elegir la longitud comercial del tubo (6, 5,8, 3, 2 o 1 m): digita el precio del tubo
        completo y se divide entre su longitud para costear por ML; además verás cuántos tubos necesitas.
      </div>

      <ImportPanel />

      <div className="grid-3" style={{ alignItems: 'end' }}>
        <NumberField
          label="TRM de la oferta (COP/USD)"
          value={d.exchangeRate}
          format={formatPesos}
          onChange={(n) =>
            n > 0 &&
            edit((x) => {
              x.exchangeRate = n;
              // Escrita a mano: se asume la TRM con que se cotizó (fecha de la oferta), editable abajo.
              x.exchangeRateOn = x.exchangeRateOn ?? x.issueDate;
              x.exchangeRateSource = 'manual';
            })
          }
        />
        <NumberField
          label="% nacionalización + transporte a bodega"
          value={d.importCostPct}
          onChange={(n) => edit((x) => void (x.importCostPct = n))}
        />
        <div>
          <div className="filters" style={{ margin: 0 }}>
            <button
              type="button"
              className="small"
              onClick={() => void fetchTrm(d.issueDate)}
              title="TRM oficial vigente el día en que se hizo la oferta"
            >
              TRM de la fecha de la oferta
            </button>
            <button type="button" className="small" onClick={() => void fetchTrm()}>
              TRM de hoy
            </button>
          </div>
          <div className="hint">{trmStatus || trmInfo}</div>
        </div>
      </div>
      <div className="grid-3">
        <TextField
          label="Fecha de la TRM (sale en la oferta)"
          type="date"
          value={d.exchangeRateOn ?? ''}
          onChange={(v) => edit((x) => void (x.exchangeRateOn = v || null))}
        />
      </div>
      {trmNeverTaken ? (
        <div className="alert warning" role="alert" style={{ marginBottom: 12 }}>
          La TRM de {formatPesos(d.exchangeRate)} no se tomó de ninguna fuente: es el valor que trae una
          cotización nueva. Los ítems en USD se están convirtiendo con ella.{' '}
          <button type="button" className="small" onClick={() => void fetchTrm()}>
            Tomar TRM de hoy
          </button>{' '}
          o escribe la TRM con la que cotizas.
        </div>
      ) : null}
      {trmAfterOffer ? (
        <div className="alert warning" role="alert" style={{ marginBottom: 12 }}>
          La TRM es del {formatLongDate(d.exchangeRateOn!)}, posterior a la oferta (
          {formatLongDate(d.issueDate)}): no es la TRM con la que se cotizó. Pulsa{' '}
          <b>"TRM de la fecha de la oferta"</b> o escribe la TRM con la que cotizaste.
        </div>
      ) : null}

      <div className="filters">
        <input
          className="input"
          style={{ flex: 1 }}
          placeholder="Buscar ítem por descripción…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Buscar ítem"
        />
        <span className="hint">
          {filter ? `${visible.length} de ${d.items.length} ítems` : `${d.items.length} ítems`}
          {catalog.data?.total ? ` · ${catalog.data.total} en catálogo` : ''}
        </span>
      </div>

      <div className="bulk-bar" role="group" aria-label="Aplicar a todos los ítems visibles">
        <span className="hint">Aplicar a los ítems visibles:</span>
        <BulkToggle
          label="Nac./transp."
          all={allOf('applyImportCost')}
          disabled={visible.length === 0}
          onClick={() => toggleAll('applyImportCost')}
        />
        <BulkToggle
          label="+IVA 19%"
          all={allOf('supplierVatIncluded')}
          disabled={visible.length === 0}
          onClick={() => toggleAll('supplierVatIncluded')}
        />
        <BulkToggle
          label="Cargar M.O."
          all={allOf('carriesFixedLabor')}
          disabled={visible.length === 0}
          onClick={() => toggleAll('carriesFixedLabor')}
        />
        <span className="bulk-field">
          <span>% M.O.</span>
          <NumberInput
            className="cell num"
            value={bulkLaborPct}
            ariaLabel="% M.O. para aplicar a todos"
            onChange={(n) => setBulkLaborPct(n ?? 0)}
          />
          <button type="button" className="small" disabled={visible.length === 0} onClick={applyLaborPct}>
            Aplicar
          </button>
        </span>
      </div>

      <div className="table-scroll">
        <table className="items-table">
          <thead>
            <tr>
              <th className="col-desc">Descripción</th>
              <th className="col-xs">Und.</th>
              <th className="col-sm">Cant.</th>
              <th className="col-sm">Moneda</th>
              <th className="col-md col-money">Precio unit. material</th>
              <th className="col-xs" title="Suma el % de nacionalización y transporte">
                ¿Nac./ transp.?
              </th>
              <th className="col-xs" title="El precio del proveedor no trae IVA: se suma 19%">
                ¿+IVA 19%?
              </th>
              <th className="col-xs">% M.O.</th>
              <th className="col-xs" title="Carga a este ítem el personal fijo y la M.O. por actividad">
                ¿Cargar M.O. aquí?
              </th>
              <th className="col-md">Costo unit.</th>
              <th className="col-sm">Complej. ítem</th>
              <th className="col-md col-money">Precio venta unit.</th>
              <th
                className="col-xs"
                title="Escribe el margen y el precio de venta del ítem se calcula solo. Déjalo vacío para volver al precio automático."
              >
                Margen
              </th>
              <th className="col-md">Costo total</th>
              <th className="row-actions" />
            </tr>
          </thead>
          <tbody>
            {visible.map((it) => {
              const b = byId.get(it.id);
              // Margen REAL del ítem (contra su costo completo: incluye su parte de otros costos,
              // pólizas, impuestos y administración): el fijado (precio de venta escrito), el que
              // reparte el cotizador si el ítem sale en la oferta, o ninguno si le falta cantidad.
              const fullCost = b?.fullUnitCost ?? 0;
              const override = it.salePriceOverride ?? 0;
              const fixed = override > 0;
              const shownMargin = fixed
                ? ((override - fullCost) / override) * 100
                : b?.isBillable
                  ? b.marginPct
                  : null;
              return (
                <tr key={it.id}>
                  <td className="col-desc">
                    <Autocomplete
                      className="cell"
                      value={it.description}
                      suggestions={catalogSuggestions}
                      placeholder="Escribe o elige del catálogo"
                      ariaLabel="Descripción"
                      onChange={(v) => setDescription(it.id, v)}
                    />
                    {it.notes || notesOpen.has(it.id) ? (
                      <textarea
                        className="cell item-notes"
                        rows={2}
                        value={it.notes}
                        placeholder="Detalle o notas para la oferta (ej. Nota: no incluye bomba jockey)"
                        aria-label="Detalle o notas del ítem para la oferta"
                        onChange={(e) => editItem(it.id, (x) => void (x.notes = e.target.value))}
                      />
                    ) : (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => setNotesOpen((s) => new Set(s).add(it.id))}
                      >
                        + Detalle / notas para la oferta
                      </button>
                    )}
                    {it.clientRef || it.group || it.priceSources?.length ? (
                      <div
                        className="hint"
                        title={it.priceSources
                          ?.map((s) => `${s.reference ? `${s.reference} · ` : ''}${s.description}`)
                          .join('\n')}
                      >
                        {[
                          it.clientRef ? `Ítem cliente #${it.clientRef}` : '',
                          it.group ?? '',
                          it.priceSources?.length
                            ? `precio: ${it.priceSources[0]!.document}${it.priceSources.length > 1 ? ` (${it.priceSources.length} líneas)` : ''}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    ) : null}
                  </td>
                  <td>
                    <input
                      className="cell"
                      value={it.unit}
                      aria-label="Unidad"
                      onChange={(e) => editItem(it.id, (x) => void (x.unit = e.target.value))}
                    />
                    {isPipeItem(it) ? (
                      <CellSelect<string>
                        style={{ marginTop: 4, minWidth: 76 }}
                        ariaLabel="Longitud comercial del tubo"
                        value={it.pipeLengthM ? String(it.pipeLengthM) : ''}
                        emptyLabel="Tubo: —"
                        options={PIPE_LENGTHS.map((l) => [String(l), pipeLengthLabel(l)] as [string, string])}
                        onChange={(v) =>
                          editItem(it.id, (x) => {
                            x.pipeLengthM = v ? Number(v) : null;
                            // Al elegir el tubo, el precio digitado es del tubo completo.
                            x.pipePricePerTube = x.pipeLengthM !== null;
                          })
                        }
                      />
                    ) : null}
                  </td>
                  <td>
                    <NumberInput
                      value={it.quantity}
                      ariaLabel="Cantidad"
                      onChange={(n) => editItem(it.id, (x) => void (x.quantity = n ?? 0))}
                    />
                    {isPipeItem(it) && it.pipeLengthM && it.quantity > 0 ? (
                      <PipeHint meters={it.quantity} lengthM={it.pipeLengthM} />
                    ) : null}
                  </td>
                  <td>
                    <CellSelect<Currency>
                      value={it.currency}
                      ariaLabel="Moneda"
                      options={CURRENCY_OPTIONS}
                      onChange={(v) => editItem(it.id, (x) => void (x.currency = v))}
                    />
                  </td>
                  <td>
                    <NumberInput
                      key={it.currency /* se vuelve a formatear al cambiar la moneda */}
                      value={it.unitPrice}
                      ariaLabel="Precio unitario"
                      format={(n) => formatPrice(n, it.currency)}
                      onChange={(n) => editItem(it.id, (x) => void (x.unitPrice = n ?? 0))}
                    />
                    {isPipeItem(it) && it.pipeLengthM ? (
                      <div
                        className="muted"
                        style={{ fontSize: 12, marginTop: 2 }}
                        title={
                          pipePriceLength(it)
                            ? `Precio del tubo de ${pipeLengthLabel(it.pipeLengthM)} ÷ ${pipeLengthLabel(it.pipeLengthM)}`
                            : 'Ítem anterior con precio por ML: elige de nuevo el tubo para digitar el precio por tubo'
                        }
                      >
                        {pipePriceLength(it)
                          ? `por tubo · ${formatPrice(it.unitPrice / pipePriceLength(it)!, it.currency)}/ML`
                          : 'precio por ML'}
                      </div>
                    ) : null}
                  </td>
                  <td className="col-center">
                    <Checkbox
                      checked={it.applyImportCost}
                      title="Nacionalización y transporte"
                      onChange={(v) => editItem(it.id, (x) => void (x.applyImportCost = v))}
                    />
                  </td>
                  <td className="col-center">
                    <Checkbox
                      checked={it.supplierVatIncluded}
                      title="Sumar IVA del proveedor"
                      onChange={(v) => editItem(it.id, (x) => void (x.supplierVatIncluded = v))}
                    />
                  </td>
                  <td>
                    <NumberInput
                      value={it.laborPct}
                      ariaLabel="% mano de obra"
                      onChange={(n) => editItem(it.id, (x) => void (x.laborPct = n ?? 0))}
                    />
                  </td>
                  <td className="col-center">
                    <Checkbox
                      checked={it.carriesFixedLabor}
                      title="Cargar M.O. fija a este ítem"
                      onChange={(v) => editItem(it.id, (x) => void (x.carriesFixedLabor = v))}
                    />
                  </td>
                  <td className="num-out">{formatCop(b?.unitCost)}</td>
                  <td>
                    <CellSelect<Complexity>
                      value={it.complexity}
                      ariaLabel="Complejidad del ítem"
                      options={ITEM_COMPLEXITY_OPTIONS}
                      onChange={(v) => editItem(it.id, (x) => void (x.complexity = v))}
                    />
                  </td>
                  <td>
                    <NumberInput
                      value={it.salePriceOverride}
                      allowNull
                      ariaLabel="Precio de venta fijo"
                      format={formatCop}
                      placeholder={formatCop(b?.saleUnitPrice ?? 0)}
                      onChange={(n) =>
                        editItem(it.id, (x) => void (x.salePriceOverride = n && n > 0 ? n : null))
                      }
                    />
                  </td>
                  <td
                    className={`margin-cell${fixed ? ' is-fixed' : ''}`}
                    style={{
                      color: shownMargin === null ? undefined : marginColor(shownMargin, d.pricing.marginPct),
                    }}
                    title={[
                      b && fullCost > 0
                        ? `Margen real: costo completo ${formatCop(fullCost)} por unidad (incluye su parte de otros costos, pólizas, impuestos y administración).`
                        : '',
                      fixed
                        ? 'Margen fijado por ti. Bórralo para volver al margen automático.'
                        : shownMargin === null
                          ? 'Pon la cantidad para ver el margen. Puedes escribir uno y queda fijado.'
                          : 'Margen automático (reparto del margen de la cotización). Escribe otro para fijarlo.',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {/* Muestra el margen real que calcula el cotizador. Escribir otro fija el precio de
                        venta del ítem (costo completo ÷ (1 − margen)), así el margen real queda en lo
                        escrito; borrarlo vuelve al automático. */}
                    <NumberInput
                      value={shownMargin === null ? null : Math.round(shownMargin * 10) / 10}
                      allowNull
                      min={-1000}
                      ariaLabel="Margen del ítem (%)"
                      format={(n) => `${n}%`}
                      placeholder="—"
                      onChange={(n) =>
                        editItem(it.id, (x) => {
                          if (n === null) {
                            x.salePriceOverride = null;
                            return;
                          }
                          if (fullCost <= 0) return;
                          const m = Math.min(n, 95) / 100;
                          x.salePriceOverride = Math.round(fullCost / (1 - m));
                        })
                      }
                    />
                  </td>
                  <td className="num-out">
                    {formatCop(b?.totalCost)}
                    {b && b.assignedFixedLabor > 0 ? (
                      <div className="hint">incl. M.O. {formatCop(b.assignedFixedLabor)}</div>
                    ) : null}
                  </td>
                  <td className="row-actions">
                    <button
                      type="button"
                      className="small"
                      title="Duplicar"
                      aria-label="Duplicar ítem"
                      onClick={() =>
                        edit((x) => {
                          const idx = x.items.findIndex((i) => i.id === it.id);
                          x.items.splice(idx + 1, 0, { ...x.items[idx]!, id: newRowId() });
                        })
                      }
                    >
                      ⧉
                    </button>
                    <button
                      type="button"
                      className="ghost-danger"
                      title="Eliminar"
                      aria-label="Eliminar ítem"
                      onClick={() => edit((x) => void (x.items = x.items.filter((i) => i.id !== it.id)))}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className="small add-row"
        onClick={() => edit((x) => void x.items.push(blankItem()))}
      >
        + Agregar ítem
      </button>

      <div className="totals-bar">
        <span>
          materiales: <b>{formatCop(t.materials)}</b>
        </span>
        <span>
          M.O. instalación: <b>{formatCop(t.itemLabor)}</b>
        </span>
        <span>
          Valor venta (subtotal): <b className="big">{formatCop(t.subtotal)}</b>
        </span>
        <span>
          Total oferta: <b className="big">{formatCop(t.total)}</b>
        </span>
      </div>
      <Alerts items={warnings} />
    </section>
  );
}

/** Equivalente decimal en tubos; el entero para comprar queda en el tooltip. */
function PipeHint({ meters, lengthM }: { meters: number; lengthM: number }) {
  const exact = pipePiecesExact(meters, lengthM);
  const toBuy = pipePieces(meters, lengthM);
  const fmt = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
  return (
    <div
      className="hint"
      title={`${meters} ML ÷ ${pipeLengthLabel(lengthM)} = ${fmt(exact)} tubos (${toBuy} para comprar)`}
    >
      {fmt(exact)} tubos
    </div>
  );
}

/** Botón que marca o desmarca una columna de sí/no en todos los ítems visibles. */
function BulkToggle({
  label,
  all,
  disabled,
  onClick,
}: {
  label: string;
  all: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`small${all ? ' active' : ''}`}
      aria-pressed={all}
      disabled={disabled}
      title={`${all ? 'Quitar' : 'Marcar'} "${label}" en todos los ítems visibles`}
      onClick={onClick}
    >
      {all ? '✓ ' : ''}
      {label}
    </button>
  );
}
