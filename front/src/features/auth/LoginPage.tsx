import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Lock, LogIn, Mail } from 'lucide-react';
import { loginSchema } from '@ggis/domain';
import { authApi, authKeys } from '../../api/auth';
import { errorMessage } from '../../shared/feedback';
import { GlassBackground } from '../../shared/GlassBackground';
import { clearSessionData, safeNext } from './AuthGate';
import { clearVoluntaryLogout } from './redirect';

/** Pantalla de inicio de sesión con la identidad de G&G Innova Solutions. */
export function LoginPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Ya en el login: la marca de «salida voluntaria» cumplió su función.
  useEffect(() => clearVoluntaryLogout(), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Revisa los datos.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const user = await authApi.login(parsed.data);
      // Nada de una sesión anterior (otro usuario) debe quedar en memoria.
      clearSessionData(qc);
      qc.setQueryData(authKeys.me, user);
      setPassword('');
      // A la página que se había pedido antes del login, o al Resumen.
      navigate(safeNext(params.get('next')), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-brand" aria-hidden="true">
        <div className="auth-brand__inner">
          <img className="auth-brand__logo" src="/brand/gyg.png" alt="" />
          <div className="auth-brand__kicker">Cotizador GGIS</div>
          <h1 className="auth-brand__title">
            Seguridad
            <br />
            que responde.
          </h1>
          <p className="auth-brand__text">
            Cotizaciones, ofertas comerciales y seguimiento de CCTV, detección y extinción de incendios,
            control de acceso, antihurto y SOLT.
          </p>
        </div>
        <span className="auth-brand__ring auth-brand__ring--1" />
        <span className="auth-brand__ring auth-brand__ring--2" />
      </section>

      <section className="auth-form-side glass-page">
        <GlassBackground />
        <form className="auth-card" onSubmit={(e) => void submit(e)} noValidate>
          <span className="auth-mark">
            <img src="/brand/gyg-mark.png" alt="G&G Innova Solutions" />
          </span>
          <h2>Iniciar sesión</h2>
          <p className="auth-card__sub">Entra con tu usuario de G&G.</p>

          <label className="auth-field">
            <span>Correo</span>
            <div className="auth-input">
              <Mail size={16} aria-hidden="true" />
              <input
                type="email"
                autoComplete="username"
                inputMode="email"
                autoFocus
                value={email}
                placeholder="nombre@ggis.com.co"
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </label>

          <label className="auth-field">
            <span>Contraseña</span>
            <div className="auth-input">
              <Lock size={16} aria-hidden="true" />
              <input
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="auth-eye"
                aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                onClick={() => setShow((s) => !s)}
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          {error ? (
            <div className="auth-error" role="alert">
              {error}
            </div>
          ) : null}

          <button type="submit" className="primary auth-submit" disabled={busy}>
            <LogIn size={16} /> {busy ? 'Entrando…' : 'Entrar'}
          </button>
          <p className="auth-card__foot">
            Solo usuarios registrados. ¿Olvidaste tu contraseña? Pídesela a un administrador.
          </p>
        </form>
      </section>
    </div>
  );
}
