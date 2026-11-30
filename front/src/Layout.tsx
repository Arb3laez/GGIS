import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router-dom';
import { FilePlus2, FileText, LayoutGrid, Search, Settings, X } from 'lucide-react';
import { useMe } from './api/auth';
import { useDashboard } from './api/queries';
import { UserMenu } from './features/auth/UserMenu';
import { NotificationsBell } from './features/notifications/NotificationsBell';

export function Layout() {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: dashboard } = useDashboard();
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const totalQuotes = dashboard?.totalQuotes ?? 0;
  const { pathname, hash } = useLocation();

  // Enlaces con ancla (#seguimientos, #cierre): desplazarse cuando la sección ya se pintó.
  useEffect(() => {
    if (!hash) return;
    const t = setTimeout(
      () => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }),
      350,
    );
    return () => clearTimeout(t);
  }, [pathname, hash]);

  function submitSearch() {
    navigate(q.trim() ? `/quotes?q=${encodeURIComponent(q.trim())}` : '/quotes');
    setSearching(false);
    setQ('');
  }

  return (
    <div className="wrap">
      <div className="shell">
        <header className="topbar no-print">
          <Link to="/" className="logo-mark" aria-label="Inicio">
            <img src="/brand/gyg-mark.png" alt="" />
          </Link>
          <nav className="pill-nav" aria-label="Principal">
            <NavLink to="/" end>
              <LayoutGrid size={16} /> <span className="label">Resumen</span>
            </NavLink>
            <NavLink to="/quotes" end>
              <FileText size={16} /> <span className="label">Cotizaciones</span>
              {totalQuotes ? (
                <span className="count" title="Cotizaciones registradas">
                  {totalQuotes}
                </span>
              ) : null}
            </NavLink>
            <NavLink to="/quotes/new">
              <FilePlus2 size={16} /> <span className="label">Nueva cotización</span>
            </NavLink>
            {me?.role === 'admin' ? (
              <NavLink to="/settings">
                <Settings size={16} /> <span className="label">Configuración</span>
              </NavLink>
            ) : null}
          </nav>
          <div className="top-actions">
            {searching ? (
              <form
                className="search-pop"
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitSearch();
                }}
              >
                <Search size={15} />
                <input
                  autoFocus
                  value={q}
                  placeholder="Cliente, proyecto u OT…"
                  aria-label="Buscar cotización"
                  onChange={(e) => setQ(e.target.value)}
                />
                <button
                  type="button"
                  className="icon-btn sm"
                  aria-label="Cerrar búsqueda"
                  onClick={() => setSearching(false)}
                >
                  <X size={14} />
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="icon-btn"
                aria-label="Buscar cotización"
                onClick={() => setSearching(true)}
              >
                <Search size={17} />
              </button>
            )}
            <NotificationsBell />
            <UserMenu />
          </div>
        </header>
        <main>
          <Outlet />
        </main>
        <ScrollRestoration />
      </div>
    </div>
  );
}
