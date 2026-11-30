import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound, LogOut, Settings } from 'lucide-react';
import { USER_ROLE_LABELS } from '@ggis/domain';
import { authApi, authKeys, useMe } from '../../api/auth';
import { clearSessionData } from './AuthGate';
import { markVoluntaryLogout } from './redirect';
import { ChangePasswordPage } from './ChangePasswordPage';

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? 'G') + (parts[1]?.[0] ?? parts[0]?.[1] ?? 'G')).toUpperCase();
}

/** Avatar de la barra superior: quién entró, su rol, cambiar contraseña y cerrar sesión. */
export function UserMenu() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!me) return null;

  async function logout() {
    setOpen(false);
    await authApi.logout().catch(() => undefined);
    // Sin usuario conectado: la ruta protegida lleva al login (sin «volver a…»: salió a propósito).
    markVoluntaryLogout();
    qc.setQueryData(authKeys.me, null);
    // Ya fuera del cotizador, se borra de la memoria lo de la sesión (cotizaciones, clientes…).
    setTimeout(() => clearSessionData(qc), 0);
  }

  return (
    <div className="user-menu" ref={box}>
      <button
        type="button"
        className="avatar"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Usuario: ${me.name}`}
        title={me.email}
        onClick={() => setOpen((o) => !o)}
      >
        {initials(me.name || me.email)}
      </button>
      {open ? (
        <div className="user-menu__pop" role="menu">
          <div className="user-menu__who">
            <div className="user-menu__name">{me.name}</div>
            <div className="user-menu__email">{me.email}</div>
            <span className="user-menu__role">{USER_ROLE_LABELS[me.role]}</span>
          </div>
          {me.role === 'admin' ? (
            <Link to="/settings" className="user-menu__item" role="menuitem" onClick={() => setOpen(false)}>
              <Settings size={16} /> Configuración
            </Link>
          ) : null}
          <button
            type="button"
            className="user-menu__item"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setChanging(true);
            }}
          >
            <KeyRound size={16} /> Cambiar contraseña
          </button>
          <button
            type="button"
            className="user-menu__item user-menu__item--danger"
            role="menuitem"
            onClick={() => void logout()}
          >
            <LogOut size={16} /> Cerrar sesión
          </button>
        </div>
      ) : null}
      {changing
        ? createPortal(
            <div
              className="modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Cambiar contraseña"
              onMouseDown={(e) => e.target === e.currentTarget && setChanging(false)}
            >
              <ChangePasswordPage onDone={() => setChanging(false)} />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
