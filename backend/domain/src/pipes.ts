/**
 * Tubería: longitudes comerciales de tubo y cálculo de cuántos tubos se necesitan.
 * La cotización se mide en ML. Si el ítem marca "precio por tubo", el precio unitario digitado
 * es el del tubo completo y el motor lo convierte a precio por ML.
 */

export const PIPE_LENGTHS = [6, 5.8, 3, 2, 1] as const;
export type PipeLength = (typeof PIPE_LENGTHS)[number];

/**
 * Ítem que se puede comprar por tubo: cualquier ítem en ML (la descripción no siempre dice
 * "tubería": "EMT 3/4", "Sch 10 AC", "Suministro e instalación…").
 */
export function isPipeItem(item: { unit: string; description: string }): boolean {
  return item.unit.trim().toUpperCase() === 'ML';
}

/**
 * Longitud del tubo por la que se divide el precio unitario, o null si el precio ya es por ML
 * (no se eligió longitud o el precio no está marcado como por tubo).
 */
export function pipePriceLength(item: {
  unit: string;
  description: string;
  pipeLengthM?: number | null;
  pipePricePerTube?: boolean;
}): number | null {
  const { pipeLengthM } = item;
  return isPipeItem(item) && item.pipePricePerTube && pipeLengthM && pipeLengthM > 0 ? pipeLengthM : null;
}

/** Etiqueta en español con la misma precisión que usa el negocio: "6 m", "5,8 m", "3,0 m". */
const PIPE_LENGTH_LABELS: Record<number, string> = {
  6: '6 m',
  5.8: '5,8 m',
  3: '3,0 m',
  2: '2,0 m',
  1: '1,0 m',
};

export function pipeLengthLabel(lengthM: number): string {
  return (
    PIPE_LENGTH_LABELS[lengthM] ??
    `${lengthM.toLocaleString('es-CO', { maximumFractionDigits: 2 })} m`
  );
}

/**
 * Equivalente exacto en tubos: `meters / lengthM`. Puede ser decimal
 * (por ejemplo, 60 ML ÷ 5,8 m = 10,34 tubos).
 */
export function pipePiecesExact(meters: number, lengthM: number | null | undefined): number {
  if (!lengthM || lengthM <= 0 || meters <= 0) return 0;
  return meters / lengthM;
}

/**
 * Número entero de tubos para comprar: redondea hacia arriba (no se compran fracciones
 * de tubo). El epsilon evita que 5,8 / 5,8 se redondee a 3 por error de punto flotante.
 */
export function pipePieces(meters: number, lengthM: number | null | undefined): number {
  if (!lengthM || lengthM <= 0 || meters <= 0) return 0;
  return Math.ceil(meters / lengthM - 1e-9);
}
