import './glass.css';

/** Fondo decorativo del estilo vidrio: manchas de color desenfocadas detrás de las tarjetas. */
export function GlassBackground() {
  return (
    <div className="glass-bg" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}
