import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { findStage, FOLLOW_UP_STAGES, formatCop, SEND_STATUS_LABELS, type SendStatus } from '@ggis/domain';

/**
 * Componentes del sistema de diseño GYG Innova (gyg-design-system/components/bundle.js),
 * reescritos en React + TypeScript con los mismos nombres de clases y props. Estilos en
 * styles/gyg.css y tokens en styles/tokens.css.
 */

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

/* ------------------------------------------------------------------ Iconos (trazo 1.75px, 24px) */
const PATHS: Record<string, Array<[string, Record<string, string | number>]>> = {
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  download: [['path', { d: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14' }]],
  upload: [['path', { d: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 19h14' }]],
  search: [
    ['circle', { cx: 11, cy: 11, r: 6 }],
    ['path', { d: 'M20 20l-4.5-4.5' }],
  ],
  chevron: [['path', { d: 'M6 9l6 6 6-6' }]],
  phone: [
    [
      'path',
      { d: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z' },
    ],
  ],
  offer: [
    ['path', { d: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z' }],
    ['path', { d: 'M14 3v5h5M9 13h6M9 17h6' }],
  ],
  edit: [['path', { d: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4' }]],
  duplicate: [
    ['rect', { x: 8, y: 8, width: 12, height: 12, rx: 2 }],
    ['path', { d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' }],
  ],
  copy: [
    ['rect', { x: 6, y: 5, width: 12, height: 16, rx: 2 }],
    ['rect', { x: 9, y: 3, width: 6, height: 4, rx: 1 }],
    ['path', { d: 'M9.5 12h5M9.5 16h5' }],
  ],
  trash: [['path', { d: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3' }]],
  calendar: [
    ['rect', { x: 4, y: 5, width: 16, height: 15, rx: 2 }],
    ['path', { d: 'M4 10h16M8 3v4M16 3v4' }],
  ],
  mail: [
    ['rect', { x: 3, y: 5, width: 18, height: 14, rx: 2 }],
    ['path', { d: 'M3 7l9 6 9-6' }],
  ],
  close: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
  check: [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]],
};

export function Icon({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg
      className={cx('gyg-icon', className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {(PATHS[name] ?? []).map(([tag, attrs], i) => {
        const El = tag as 'path';
        return <El key={i} {...attrs} />;
      })}
    </svg>
  );
}

/* ------------------------------------------------------------------ Botones */
export function Button({
  variant = 'primary',
  icon,
  collapse,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary';
  icon?: string;
  collapse?: boolean;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'gyg-btn',
        'body-strong',
        `gyg-btn--${variant}`,
        collapse && 'gyg-btn--collapse',
        className,
      )}
    >
      {icon ? <Icon name={icon} /> : null}
      {children != null ? <span className="gyg-btn__label">{children}</span> : null}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  tone,
  onClick,
  disabled,
  className,
}: {
  icon: string;
  label: string;
  tone?: 'danger';
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={cx('gyg-ib', tone === 'danger' && 'gyg-ib--danger', className)}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} />
    </button>
  );
}

/* ------------------------------------------------------------------ Filtros */
export interface Option {
  value: string;
  label: string;
}

export function FilterPills({
  options,
  value,
  onChange,
  label = 'Filtrar por estado',
}: {
  options: Array<Option & { count?: number }>;
  value: string;
  onChange?: (v: string) => void;
  label?: string;
}) {
  return (
    <div className="gyg-pills" role="group" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            className={cx('gyg-pill', 'body-strong', on && 'is-on')}
            onClick={() => onChange?.(o.value)}
          >
            {o.label}
            {o.count != null ? <span className="gyg-pill__count meta">{o.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Buscar',
  className,
}: {
  value: string;
  onChange?: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <label className={cx('gyg-field', 'gyg-field--search', className)}>
      <Icon name="search" />
      <input
        type="search"
        spellCheck={false}
        autoComplete="off"
        className="gyg-field__input body"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onChange?.(e.target.value)}
      />
    </label>
  );
}

function withCaption(caption: string | undefined, className: string | undefined, field: ReactNode) {
  return caption ? (
    <div className={cx('gyg-fw', className)}>
      <span className="meta gyg-fw__cap">{caption}</span>
      {field}
    </div>
  ) : (
    field
  );
}

/** Lista desplegable de los formularios GYG (filtros y panel de edición). */
export function SelectField({
  label,
  caption,
  value,
  onChange,
  options,
  className,
  disabled,
}: {
  label?: string;
  caption?: string;
  value: string;
  onChange?: (v: string) => void;
  options: Option[];
  className?: string;
  disabled?: boolean;
}) {
  const field = (
    <MenuSelect
      value={value}
      onChange={onChange}
      options={options}
      ariaLabel={label ?? caption}
      disabled={disabled}
      className={cx('gyg-field', 'gyg-field--select', !caption && className)}
      buttonClassName="gyg-field__input gyg-select__btn body"
      chevronClassName="gyg-field__chev"
    />
  );
  return withCaption(caption, className, field);
}

/**
 * Posición de un menú flotante (position: fixed) junto a un campo: debajo, o arriba si no cabe;
 * nunca se sale de la pantalla. `want` es el alto deseado; el ancho va de minWidth a maxWidth.
 */
function floatingStyle(r: DOMRect, want: number, minWidth: number, maxWidth = Infinity): CSSProperties {
  const gap = 6;
  const edge = 12;
  const below = window.innerHeight - r.bottom - gap - edge;
  const above = r.top - gap - edge;
  const up = below < Math.min(want, 200) && above > below;
  const width = Math.min(Math.max(r.width, minWidth), maxWidth, window.innerWidth - edge * 2);
  const left = Math.max(edge, Math.min(r.left, window.innerWidth - width - edge));
  return {
    left,
    width,
    maxHeight: Math.min(want, up ? above : below),
    ...(up ? { bottom: window.innerHeight - r.top + gap } : { top: r.bottom + gap }),
  };
}

/** Texto sin tildes y en minúscula, para buscar sin que importen las tildes ni las mayúsculas. */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Resalta en negrita las palabras buscadas dentro de la opción. */
function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const folded = fold(text);
  const marks = new Array<boolean>(text.length).fill(false);
  for (const w of words) {
    let i = folded.indexOf(w);
    while (i >= 0) {
      for (let k = i; k < i + w.length; k++) marks[k] = true;
      i = folded.indexOf(w, i + w.length);
    }
  }
  const parts: ReactNode[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || marks[i] !== marks[start]) {
      const chunk = text.slice(start, i);
      parts.push(marks[start] ? <mark key={start}>{chunk}</mark> : chunk);
      start = i;
    }
  }
  return <>{parts}</>;
}

export interface Suggestion {
  value: string;
  /** Dato secundario bajo la opción (ej. unidad y precio). */
  meta?: string;
}

/**
 * Campo de texto con sugerencias (reemplaza al datalist nativo, que no se puede diseñar y corta
 * los textos largos). Filtra mientras se escribe, sin importar tildes ni el orden de las palabras;
 * se maneja con flechas, Enter y Escape. Se puede escribir un texto que no esté en la lista.
 */
export function Autocomplete({
  value,
  onChange,
  suggestions,
  placeholder,
  ariaLabel,
  className,
  onBlur,
  limit = 60,
}: {
  value: string;
  onChange: (v: string) => void;
  suggestions: Suggestion[];
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  onBlur?: () => void;
  limit?: number;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [style, setStyle] = useState<CSSProperties>({});
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  const words = fold(value).split(/\s+/).filter(Boolean);
  const matches = suggestions.filter((s) => {
    const f = fold(s.value);
    return words.every((w) => f.includes(w)) && f !== words.join(' ');
  });
  const shown = matches.slice(0, limit);
  const isOpen = open && shown.length > 0;

  const place = useCallback(() => {
    const r = input.current?.getBoundingClientRect();
    if (r) setStyle(floatingStyle(r, 380, 420, 640));
  }, []);

  useLayoutEffect(() => {
    if (isOpen) place();
  }, [isOpen, place, shown.length]);

  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [isOpen, place]);

  useEffect(() => {
    if (isOpen && active >= 0)
      list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, active]);

  function choose(i: number) {
    const s = shown[i];
    if (s) onChange(s.value);
    setOpen(false);
    setActive(-1);
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      setActive((a) => Math.min(a + 1, shown.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, -1));
    } else if (e.key === 'Enter' && isOpen && active >= 0) {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape' && isOpen) {
      // Solo cierra las sugerencias, no el panel o diálogo que contiene el campo.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <>
      <input
        ref={input}
        className={className}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls={isOpen ? `${id}-list` : undefined}
        aria-activedescendant={isOpen && active >= 0 ? `${id}-o${active}` : undefined}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
          onBlur?.();
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={onKey}
      />
      {isOpen
        ? createPortal(
            <ul
              ref={list}
              id={`${id}-list`}
              role="listbox"
              aria-label={ariaLabel}
              className="gyg-menu gyg-menu--suggest"
              style={style}
              // Evita que el clic quite el foco del campo antes de elegir.
              onMouseDown={(e) => e.preventDefault()}
            >
              <li className="gyg-menu__head" role="presentation">
                {words.length
                  ? `${matches.length} coincidencia${matches.length === 1 ? '' : 's'}`
                  : `${suggestions.length} en el catálogo · escribe para filtrar`}
              </li>
              {shown.map((s, i) => (
                <li
                  key={s.value}
                  id={`${id}-o${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={i === active}
                  className={cx('gyg-menu__opt', 'gyg-menu__opt--stack', i === active && 'is-active')}
                  onPointerMove={() => i !== active && setActive(i)}
                  onClick={() => choose(i)}
                >
                  <span className="gyg-menu__label">
                    <Highlight text={s.value} words={words} />
                  </span>
                  {s.meta ? <span className="gyg-menu__meta">{s.meta}</span> : null}
                </li>
              ))}
              {matches.length > shown.length ? (
                <li className="gyg-menu__head" role="presentation">
                  y {matches.length - shown.length} más · sigue escribiendo para afinar
                </li>
              ) : null}
            </ul>,
            document.body,
          )
        : null}
    </>
  );
}

/**
 * Lista desplegable con el estilo de la app (el menú nativo del navegador no se puede diseñar).
 * Se maneja con teclado como un select: flechas, Inicio/Fin, Enter, Escape y escribir la inicial.
 * El menú se dibuja sobre la página (portal) para que ninguna tarjeta o panel lo corte.
 * El aspecto del campo lo da quien la usa (className / buttonClassName); el menú es el mismo.
 */
export function MenuSelect({
  value,
  onChange,
  options,
  ariaLabel,
  disabled,
  className,
  buttonClassName,
  chevronClassName,
  style: wrapStyle,
  buttonStyle,
}: {
  value: string;
  onChange?: (v: string) => void;
  options: Option[];
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
  chevronClassName?: string;
  style?: CSSProperties;
  buttonStyle?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [style, setStyle] = useState<CSSProperties>({});
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const id = useId();
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const current = options[selected];

  /** Ubica el menú bajo el campo; si no cabe abajo, lo abre hacia arriba. */
  const place = useCallback(() => {
    const r = wrap.current?.getBoundingClientRect();
    if (r) setStyle(floatingStyle(r, Math.min(options.length * 38 + 12, 340), 200));
  }, [options.length]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!list.current?.contains(t) && !btn.current?.contains(t)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  function show() {
    if (disabled) return;
    setActive(selected);
    setOpen(true);
  }
  function close(focus = true) {
    setOpen(false);
    if (focus) btn.current?.focus();
  }
  function choose(i: number) {
    const o = options[i];
    if (o && o.value !== value) onChange?.(o.value);
    close();
  }

  function onButtonKey(e: KeyboardEvent) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      show();
    }
  }
  function onListKey(e: KeyboardEvent) {
    const last = options.length - 1;
    const move: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
      PageDown: Math.min(active + 8, last),
      PageUp: Math.max(active - 8, 0),
    };
    if (e.key in move) {
      e.preventDefault();
      setActive(move[e.key]!);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape') {
      // Solo cierra la lista, no el panel o diálogo que la contiene.
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      // Escribir la inicial (o varias letras seguidas) salta a la opción que empieza así.
      const now = Date.now();
      const text = (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current = { text, at: now };
      const i = options.findIndex((o) => o.label.toLowerCase().startsWith(text));
      if (i >= 0) setActive(i);
    }
  }

  return (
    <div ref={wrap} className={cx(className, open && 'is-open', disabled && 'is-disabled')} style={wrapStyle}>
      <button
        ref={btn}
        type="button"
        className={buttonClassName}
        style={buttonStyle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={(e) => {
          // Dentro de un <label> el clic se repetiría sobre el botón; se atiende una sola vez.
          e.preventDefault();
          if (open) close();
          else show();
        }}
        onKeyDown={onButtonKey}
      >
        <span className="gyg-select__value">{current?.label ?? ''}</span>
      </button>
      <Icon name="chevron" className={chevronClassName} />
      {open
        ? createPortal(
            <ul
              ref={list}
              id={`${id}-list`}
              role="listbox"
              tabIndex={-1}
              aria-label={ariaLabel}
              aria-activedescendant={`${id}-o${active}`}
              className="gyg-menu"
              style={style}
              onKeyDown={onListKey}
            >
              {options.map((o, i) => (
                <li
                  key={o.value}
                  id={`${id}-o${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={i === selected}
                  className={cx(
                    'gyg-menu__opt',
                    i === active && 'is-active',
                    i === selected && 'is-selected',
                  )}
                  onPointerMove={() => i !== active && setActive(i)}
                  onClick={() => choose(i)}
                >
                  <span>{o.label}</span>
                  {i === selected ? <Icon name="check" size={16} /> : null}
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}
    </div>
  );
}

export function TextField({
  caption,
  label,
  value,
  onChange,
  type = 'text',
  inputMode,
  multiline,
  rows = 3,
  placeholder,
  className,
  disabled,
  maxLength,
}: {
  caption?: string;
  label?: string;
  value?: string | number | null;
  onChange?: (v: string) => void;
  type?: string;
  inputMode?: 'text' | 'numeric' | 'tel' | 'decimal';
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  maxLength?: number;
}) {
  const common = {
    className: 'gyg-field__input body',
    value: value ?? '',
    placeholder,
    disabled,
    maxLength,
    'aria-label': label ?? caption,
  };
  const control = multiline ? (
    <textarea rows={rows} {...common} onChange={(e) => onChange?.(e.target.value)} />
  ) : (
    <input type={type} inputMode={inputMode} {...common} onChange={(e) => onChange?.(e.target.value)} />
  );
  const field = (
    <label
      className={cx('gyg-field', 'gyg-field--text', multiline && 'gyg-field--area', !caption && className)}
    >
      {control}
    </label>
  );
  return withCaption(caption, className, field);
}

/* ------------------------------------------------------------------ Estado */
/** Estados del sistema de diseño (negotiation = En negociación). */
export type GygStatus = 'sent' | 'negotiation' | 'won' | 'lost' | 'replaced';
export const GYG_STATUSES: Array<{ value: GygStatus; label: string }> = [
  { value: 'sent', label: 'Enviada' },
  { value: 'negotiation', label: 'En negociación' },
  { value: 'won', label: 'Adjudicada' },
  { value: 'lost', label: 'Perdida' },
  { value: 'replaced', label: 'Sustituida' },
];

export function StatusSelect({
  value,
  onChange,
  label = 'Estado de la cotización',
  disabled,
  className,
}: {
  value: GygStatus;
  onChange?: (v: GygStatus) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}) {
  const current = GYG_STATUSES.find((o) => o.value === value) ?? GYG_STATUSES[0]!;
  return (
    <span className={cx('gyg-status', `gyg-status--${current.value}`, className)}>
      <span className="gyg-status__dot" aria-hidden="true" />
      <span className="gyg-status__label body-strong">{current.label}</span>
      <Icon name="chevron" size={16} />
      {/* Botón invisible sobre la píldora que abre el menú de diseño propio. */}
      <MenuSelect
        value={current.value}
        options={GYG_STATUSES}
        ariaLabel={label}
        disabled={disabled}
        onChange={(v) => onChange?.(v as GygStatus)}
        className="gyg-status__menu"
        buttonClassName="gyg-status__select"
        chevronClassName="gyg-status__nochev"
      />
    </span>
  );
}

/* ------------------------------------------------------------------ Tarjeta de cotización */
export type QuoteAction = 'view' | 'edit' | 'duplicate' | 'copy' | 'delete';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
export function monthOf(date: string | null | undefined): string {
  const m = /^\d{4}-(\d{2})/.exec(date ?? '');
  return m ? (MONTHS[Number(m[1]) - 1] ?? '') : '';
}
export const MONTH_OPTIONS = MONTHS;
const cap1 = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

export interface QuoteCardProps {
  client?: string;
  /** Destino del enlace del nombre del cliente (abre el editor completo). */
  href?: string;
  identification?: string;
  project?: string;
  type?: string;
  sendStatus?: SendStatus | null;
  closeDate?: string | null;
  phone2?: string;
  code?: string;
  date?: string;
  age?: string;
  unit?: string | null;
  service?: string | null;
  contactName?: string;
  phone?: string;
  status: GygStatus;
  stage?: string | null;
  probability?: number | null;
  due?: { label: string; overdue?: boolean } | null;
  responded?: boolean;
  note?: string;
  /** Observación escrita para la etapa actual. */
  stageNote?: string;
  total?: number;
  onStatusChange?: (v: GygStatus) => void;
  onAction?: (k: QuoteAction) => void;
  /** Acciones adicionales de la app (p. ej. Sustituir, Análisis de costos) dentro de "Más detalles". */
  extraActions?: ReactNode;
}

export function QuoteCard(p: QuoteCardProps) {
  const [open, setOpen] = useState(false);
  const act = (k: QuoteAction) => () => p.onAction?.(k);
  const st = findStage(p.stage);
  const pct = p.probability != null ? p.probability : st ? st.pct : null;
  const stageText = [st ? st.label : p.stage || 'Etapa sin definir'];
  if (pct != null) stageText.push(`${pct}% de cierre`);
  const tags = [p.unit, p.service].filter(Boolean) as string[];
  const metaParts = [p.code, p.date && p.date + (p.age ? ` (${p.age})` : '')].filter(Boolean).join(' · ');
  const sendLabel = p.sendStatus ? SEND_STATUS_LABELS[p.sendStatus] : null;
  const dash = '—';
  const detail: Array<[string, string]> = [
    ['Identificación (NIT / CC)', p.identification || dash],
    ['Sucursal / proyecto', p.project || dash],
    ['Estado de envío', sendLabel ?? dash],
    ['Mes', cap1(monthOf(p.date)) || dash],
    ['Cierre estimado', p.closeDate || dash],
    ['Teléfono 2', p.phone2 || dash],
    [`Observación de la etapa${st ? ` · ${st.label}` : ''}`, p.stageNote || dash],
    ['Observación general', p.note || dash],
  ];
  const clientName = p.client || '(sin cliente)';

  return (
    <div className="gyg-qwrap">
      <article className={cx('gyg-q', open && 'is-open')}>
        <div className="gyg-q__client">
          {p.href ? (
            <Link to={p.href} className={cx('card-title', !p.client && 'gyg-muted')}>
              {clientName}
            </Link>
          ) : (
            <div className={cx('card-title', !p.client && 'gyg-muted')}>{clientName}</div>
          )}
          {p.project ? <div className="body gyg-q__project">{p.project}</div> : null}
          <div className="meta gyg-muted gyg-q__meta">
            {metaParts}
            {tags.map((t) => (
              <span key={t} className="gyg-tag">
                {t}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="gyg-q__more meta"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Ocultar detalle' : 'Más detalles'}
            <Icon name="chevron" size={14} />
          </button>
        </div>

        <div className="gyg-q__contact">
          <div className={cx('body', !p.contactName && 'gyg-muted')}>{p.contactName || 'Sin contacto'}</div>
          {p.phone ? (
            <a className="gyg-q__phone body" href={`tel:${p.phone.replace(/[^+\d]/g, '')}`}>
              <Icon name="phone" size={16} />
              {p.phone}
            </a>
          ) : (
            <div className="meta gyg-muted">Sin teléfono</div>
          )}
        </div>

        <div className="gyg-q__status">
          <div className="gyg-q__chips">
            <StatusSelect
              value={p.status}
              onChange={p.onStatusChange}
              label={`Estado de ${p.code ?? 'la cotización'}`}
            />
          </div>
          <div className="meta gyg-muted">{stageText.join(' · ')}</div>
          {p.stageNote ? (
            <div className="meta gyg-stage-note" title={p.stageNote}>
              {p.stageNote}
            </div>
          ) : null}
        </div>

        <div className="gyg-q__follow">
          {p.due ? (
            <div className={cx('meta', 'gyg-q__due', p.due.overdue && 'is-overdue')}>
              <Icon name="calendar" size={14} />
              {p.due.label}
            </div>
          ) : (
            <div className="meta gyg-muted">Sin seguimiento</div>
          )}
          {sendLabel ? (
            <span className="gyg-chip meta">
              <Icon name="mail" size={14} />
              {sendLabel}
            </span>
          ) : null}
          {p.responded ? (
            <span className="gyg-chip meta">
              <Icon name="check" size={14} />
              Cliente respondió
            </span>
          ) : null}
          {p.note ? <div className="meta gyg-muted gyg-q__note">{p.note}</div> : null}
        </div>

        <div className="gyg-q__total amount">{formatCop(p.total ?? 0)}</div>

        <div className="gyg-q__actions">
          <Button variant="secondary" icon="offer" onClick={act('view')} className="gyg-q__offer">
            Oferta
          </Button>
          <IconButton icon="edit" label="Editar" onClick={act('edit')} />
          <IconButton icon="duplicate" label="Duplicar" onClick={act('duplicate')} />
          <IconButton icon="copy" label="Copiar" onClick={act('copy')} />
          <IconButton icon="trash" label="Eliminar" tone="danger" onClick={act('delete')} />
        </div>

        {open ? (
          <dl className="gyg-q__detail">
            {detail.map(([k, v]) => (
              <div
                key={k}
                className={cx(
                  'gyg-q__kv',
                  (k.startsWith('Observación') || k === 'Sucursal / proyecto') && 'is-wide',
                )}
              >
                <dt className="meta gyg-muted">{k}</dt>
                <dd className="body">{v}</dd>
              </div>
            ))}
            {p.extraActions ? <div className="gyg-q__extra">{p.extraActions}</div> : null}
          </dl>
        ) : null}
      </article>
    </div>
  );
}

/* ------------------------------------------------------------------ Resumen por etapa */
export interface StageItem {
  value: string;
  label: string;
  pct: number | null;
  count: number;
  total?: number;
}

const ofertas = (n: number) => `${n} ${n === 1 ? 'oferta' : 'ofertas'}`;

export function StageSummary({
  items,
  allCount,
  allTotal,
  value,
  onChange,
  label = 'Seguimiento de ofertas por etapa',
}: {
  items: StageItem[];
  allCount?: number;
  allTotal?: number;
  value: string;
  onChange?: (v: string) => void;
  label?: string;
}) {
  const all: StageItem = {
    value: 'all',
    label: 'Todas las etapas',
    pct: null,
    count: allCount ?? items.reduce((n, i) => n + i.count, 0),
    total: allTotal ?? items.reduce((n, i) => n + (i.total ?? 0), 0),
  };
  return (
    <div className="gyg-stages" role="group" aria-label={label}>
      {[all, ...items].map((i) => {
        const on = i.value === value;
        return (
          <button
            key={i.value}
            type="button"
            aria-pressed={on}
            className={cx('gyg-stage', on && 'is-on')}
            onClick={() => onChange?.(i.value)}
          >
            <span className="gyg-stage__top">
              <span className="body-strong">{i.label}</span>
              {i.pct != null ? <span className="gyg-stage__pct meta">{i.pct}%</span> : null}
            </span>
            <span className="gyg-stage__n meta">{ofertas(i.count)}</span>
            <span className="gyg-stage__sum body-strong">{formatCop(i.total ?? 0)}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Opciones del selector de nivel de oferta, con su probabilidad. */
export const STAGE_OPTIONS: Option[] = [
  { value: '', label: 'Etapa sin definir' },
  ...FOLLOW_UP_STAGES.map((s) => ({
    value: s.value,
    label: s.label + (s.pct != null ? ` (${s.pct}%)` : ''),
  })),
];

/* ------------------------------------------------------------------ Contenedores */
export function QuoteList({
  children,
  showHeader = true,
  label = 'Listado de cotizaciones',
}: {
  children?: ReactNode;
  showHeader?: boolean;
  label?: string;
}) {
  const labels = ['Cliente / proyecto', 'Contacto', 'Estado y etapa', 'Seguimiento', 'Total', ''];
  return (
    <section className="gyg-list" aria-label={label}>
      {showHeader ? (
        <div className="gyg-list__head col-label" aria-hidden="true">
          {labels.map((l, i) => (
            <span key={i} className={i === 4 ? 'is-right' : ''}>
              {l}
            </span>
          ))}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <div className="gyg-hwrap">
      <header className="gyg-header">
        <div>
          <h1 className="page-title gyg-header__title">{title}</h1>
          {subtitle ? <p className="body gyg-muted gyg-header__sub">{subtitle}</p> : null}
        </div>
        <div className="gyg-header__actions">{children}</div>
      </header>
    </div>
  );
}
