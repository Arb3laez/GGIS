import { Router, type CookieOptions, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { changePasswordSchema, loginSchema, type AuthUser, type UserRole } from '@ggis/domain';
import { validate } from '../../lib/validate';
import { forbidden, unauthorized, type AuthService } from './auth.service';

export const SESSION_COOKIE = 'ggis_sid';

/** Lee una cookie del encabezado (sin dependencias: solo se usa la de la sesión). */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/** Usuario de la sesión de esta petición (lo pone requireAuth). */
export const currentUser = (res: Response): AuthUser => res.locals.user as AuthUser;

/** Exige sesión iniciada (usuarios registrados). */
export function requireAuth(auth: AuthService) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = auth.userForToken(readCookie(req, SESSION_COOKIE));
    if (!user) throw unauthorized();
    res.locals.user = user;
    next();
  };
}

/** Exige uno de los roles indicados (después de requireAuth). */
export function requireRole(...roles: UserRole[]) {
  return (_req: Request, res: Response, next: NextFunction) => {
    if (!roles.includes(currentUser(res).role)) throw forbidden();
    next();
  };
}

export function authRouter(auth: AuthService, opts: { secureCookie: boolean; sessionHours: number }): Router {
  const r = Router();
  const cookie: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: opts.secureCookie,
    path: '/',
  };

  // Frena la adivinanza de contraseñas: 10 intentos por IP cada 15 minutos.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: {
      error: { code: 'rate_limited', message: 'Demasiados intentos. Espera 15 minutos y vuelve a intentar.' },
    },
  });

  r.post('/login', loginLimiter, (req, res) => {
    const body = validate(loginSchema, req.body);
    const { token, user } = auth.login(body.email, body.password);
    res.cookie(SESSION_COOKIE, token, { ...cookie, maxAge: opts.sessionHours * 3_600_000 });
    res.json(user);
  });

  r.post('/logout', (req, res) => {
    auth.logout(readCookie(req, SESSION_COOKIE));
    res.clearCookie(SESSION_COOKIE, cookie);
    res.status(204).end();
  });

  // Quién está conectado.
  r.get('/me', (req, res) => {
    const user = auth.userForToken(readCookie(req, SESSION_COOKIE));
    if (!user) throw unauthorized();
    res.json(user);
  });

  r.post('/password', (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    const user = auth.userForToken(token);
    if (!user || !token) throw unauthorized();
    const body = validate(changePasswordSchema, req.body);
    res.json(auth.changePassword(user.id, token, body.currentPassword, body.newPassword));
  });

  return r;
}
