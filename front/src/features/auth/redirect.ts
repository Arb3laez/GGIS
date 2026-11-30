/** Ruta del inicio de sesión. */
export const LOGIN_PATH = '/login';

/**
 * Destino seguro después de entrar: solo rutas internas del cotizador (empiezan por una sola «/»)
 * y nunca el propio login. Evita redirigir a otro sitio con un enlace manipulado (?next=//…).
 */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  if (next === LOGIN_PATH || next.startsWith(`${LOGIN_PATH}?`) || next.startsWith(`${LOGIN_PATH}#`))
    return '/';
  return next;
}

/**
 * Salida voluntaria («Cerrar sesión»): el login se abre sin «volver a…», para que quien entre
 * después no aterrice en la página del usuario anterior. Si la sesión vence sola, sí se recuerda.
 */
let voluntaryLogout = false;
export const markVoluntaryLogout = () => {
  voluntaryLogout = true;
};
/** Se lee al decidir a dónde ir (sin borrarla: React puede dibujar dos veces). */
export const isVoluntaryLogout = () => voluntaryLogout;
/** Se borra cuando ya se mostró el login. */
export const clearVoluntaryLogout = () => {
  voluntaryLogout = false;
};
