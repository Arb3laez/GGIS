import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { authKeys, useMe } from '../../api/auth';
import { SESSION_EVENT } from '../../api/http';
import { LoginPage } from './LoginPage';
import { isVoluntaryLogout, LOGIN_PATH, safeNext } from './redirect';
import './auth.css';

export { LOGIN_PATH, safeNext } from './redirect';

/** Borra de la memoria todo lo de la sesión anterior (cotizaciones, clientes…), salvo el acceso. */
export function clearSessionData(qc: QueryClient) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== authKeys.me[0] });
}

/** Escucha los avisos de «sesión terminada» de la API y vuelve a consultar quién está conectado. */
export function SessionWatcher() {
  const qc = useQueryClient();
  useEffect(() => {
    const onSession = () => void qc.invalidateQueries({ queryKey: authKeys.me });
    window.addEventListener(SESSION_EVENT, onSession);
    return () => window.removeEventListener(SESSION_EVENT, onSession);
  }, [qc]);
  return null;
}

function Splash({ error, onRetry }: { error?: boolean; onRetry?: () => void }) {
  return (
    <div className="auth-splash" role={error ? 'alert' : 'status'} aria-live="polite">
      <span className="auth-mark auth-mark--lg">
        <img src="/brand/gyg-mark.png" alt="" />
      </span>
      <span>{error ? 'No se pudo conectar con el cotizador.' : 'Cargando…'}</span>
      {error ? (
        <button type="button" className="primary" onClick={onRetry}>
          Reintentar
        </button>
      ) : null}
    </div>
  );
}

/**
 * Rutas protegidas: solo usuarios registrados con sesión. Sin sesión (o si venció) lleva al login
 * recordando la página pedida, para volver a ella al entrar.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return <Splash />;
  if (me.isError) return <Splash error onRetry={() => void me.refetch()} />;
  if (!me.data) {
    const here = `${location.pathname}${location.search}${location.hash}`;
    const remember = here !== '/' && !isVoluntaryLogout();
    const to = remember ? `${LOGIN_PATH}?next=${encodeURIComponent(here)}` : LOGIN_PATH;
    return <Navigate to={to} replace />;
  }
  return <>{children}</>;
}

/** Ruta /login: si ya hay sesión, va directo al cotizador (o a la página que se había pedido). */
export function LoginRoute() {
  const me = useMe();
  const [params] = useSearchParams();
  if (me.isPending) return <Splash />;
  if (me.data) return <Navigate to={safeNext(params.get('next'))} replace />;
  return <LoginPage />;
}
