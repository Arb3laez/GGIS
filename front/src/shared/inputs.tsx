import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MenuSelect } from './gyg/gyg';

/** Pesos con punto de miles (admite decimales): $16.000 · $12,5. */
export const formatPesos = (n: number) => `$${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })}`;

/** Precio en la moneda del ítem: $16.000 · US$ 650. */
export const formatPrice = (n: number, currency: 'COP' | 'USD') =>
  currency === 'USD' ? `US$ ${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })}` : formatPesos(n);

/**
 * Entrada numérica controlada que permite escribir libremente ("1.", "", "0,5") y solo envía el
 * número cuando es válido. Acepta coma decimal. Con `format`, fuera de foco muestra el valor
 * formateado (p. ej. "$3.238.113") y al enfocarlo vuelve al número limpio para editarlo.
 */
export function NumberInput({
  value,
  onChange,
  step,
  min = 0,
  className = 'cell num',
  placeholder,
  ariaLabel,
  allowNull = false,
  format,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  step?: number;
  min?: number;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  allowNull?: boolean;
  format?: (n: number) => string;
}) {
  const shown = (v: number | null) => (v === null ? '' : format ? format(v) : String(v));
  const [text, setText] = useState(() => shown(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(shown(value));
    // `format` puede ser una función nueva en cada render; basta con reaccionar al valor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      className={className}
      inputMode="decimal"
      type="text"
      value={text}
      step={step}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        focused.current = true;
        if (format) setText(value === null ? '' : String(value));
      }}
      onBlur={() => {
        focused.current = false;
        setText(shown(value));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        const normalized = raw.replace(/\s/g, '').replace(',', '.');
        if (normalized === '') {
          onChange(allowNull ? null : 0);
          return;
        }
        const n = Number(normalized);
        if (Number.isFinite(n) && n >= min) onChange(n);
      }}
    />
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint ? <div className="hint">{hint}</div> : null}
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: 'text' | 'email' | 'date' | 'tel';
  hint?: ReactNode;
}) {
  return (
    <Field label={label} hint={hint}>
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  hint,
  step,
  format,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  hint?: ReactNode;
  step?: number;
  /** Formato a mostrar fuera de foco (p. ej. pesos). */
  format?: (n: number) => string;
}) {
  return (
    <Field label={label} hint={hint}>
      <NumberInput
        className=""
        value={value}
        step={step}
        format={format}
        onChange={(n) => onChange(n ?? 0)}
      />
    </Field>
  );
}

export function TextArea({
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <Field label={label}>
      <textarea
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  emptyLabel,
}: {
  label: string;
  value: T | null;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T | null) => void;
  hint?: ReactNode;
  emptyLabel?: string;
}) {
  // Misma lista desplegable de diseño propio que en Cotizaciones (no el menú nativo del navegador).
  const items = [
    ...(emptyLabel !== undefined ? [{ value: '', label: emptyLabel }] : []),
    ...options.map(([v, l]) => ({ value: v as string, label: l })),
  ];
  return (
    <Field label={label} hint={hint}>
      <MenuSelect
        value={value ?? ''}
        options={items}
        onChange={(v) => onChange((v || null) as T | null)}
        ariaLabel={label}
        className="gyg-mselect"
        buttonClassName="gyg-mselect__btn"
        chevronClassName="gyg-mselect__chev"
      />
    </Field>
  );
}

/**
 * Lista desplegable compacta para tablas y filas (tipo de pago, moneda, complejidad…), con el
 * mismo menú de diseño propio que el resto del cotizador.
 */
export function CellSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  emptyLabel,
  style,
  disabled,
}: {
  value: T | '';
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (v: T) => void;
  ariaLabel?: string;
  /** Opción vacía al inicio (ej. «Asignar a ítem…»). */
  emptyLabel?: string;
  style?: CSSProperties;
  disabled?: boolean;
}) {
  const items = [
    ...(emptyLabel !== undefined ? [{ value: '', label: emptyLabel }] : []),
    ...options.map(([v, l]) => ({ value: v as string, label: l })),
  ];
  return (
    <MenuSelect
      value={value}
      options={items}
      onChange={(v) => onChange(v as T)}
      ariaLabel={ariaLabel}
      disabled={disabled}
      style={style}
      className="gyg-mselect gyg-mselect--cell"
      buttonClassName="gyg-mselect__btn"
      chevronClassName="gyg-mselect__chev"
    />
  );
}

export function Checkbox({
  checked,
  onChange,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title?: string;
}) {
  const id = useId();
  return (
    <input
      id={id}
      type="checkbox"
      checked={checked}
      title={title}
      aria-label={title}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}
