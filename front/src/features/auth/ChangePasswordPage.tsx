import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { changePasswordSchema, MIN_PASSWORD_LENGTH } from '@ggis/domain';
import { authApi, authKeys } from '../../api/auth';
import { errorMessage } from '../../shared/feedback';

/** Cambio de contraseña voluntario, desde el menú del usuario (ventana que se puede cerrar). */
export function ChangePasswordPage({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== repeat) {
      setError('La contraseña nueva y su confirmación no coinciden.');
      return;
    }
    const parsed = changePasswordSchema.safeParse({ currentPassword: current, newPassword: next });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Revisa los datos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await authApi.changePassword(parsed.data);
      qc.setQueryData(authKeys.me, updated);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth-card" onSubmit={(e) => void submit(e)} noValidate>
      <span className="auth-card__icon" aria-hidden="true">
        <KeyRound size={22} />
      </span>
      <h2>Cambiar contraseña</h2>
      <p className="auth-card__sub">Al cambiarla se cierran tus sesiones en otros equipos.</p>

      <label className="auth-field">
        <span>Contraseña actual</span>
        <div className="auth-input">
          <input
            type="password"
            autoComplete="current-password"
            autoFocus
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </div>
      </label>
      <label className="auth-field">
        <span>Contraseña nueva (mínimo {MIN_PASSWORD_LENGTH} caracteres)</span>
        <div className="auth-input">
          <input
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </div>
      </label>
      <label className="auth-field">
        <span>Repite la contraseña nueva</span>
        <div className="auth-input">
          <input
            type="password"
            autoComplete="new-password"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
        </div>
      </label>

      {error ? (
        <div className="auth-error" role="alert">
          {error}
        </div>
      ) : null}

      <button type="submit" className="primary auth-submit" disabled={busy}>
        <KeyRound size={16} /> {busy ? 'Guardando…' : 'Guardar contraseña'}
      </button>
      <button type="button" className="auth-link" onClick={onDone}>
        Cancelar
      </button>
    </form>
  );
}
