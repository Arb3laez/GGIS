import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AuthUser, UserRole } from '@ggis/domain';
import type { Database } from '../../db/database';
import { AppError } from '../../lib/errors';
import type { Logger } from '../../lib/logger';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  password_hash: string;
  disabled_at: string | null;
}

const toUser = (r: UserRow): AuthUser => ({
  id: r.id,
  email: r.email,
  name: r.name,
  role: r.role,
});

/** El token viaja en la cookie; en la base solo queda su hash. */
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export const unauthorized = () =>
  new AppError(401, 'unauthorized', 'Tu sesión terminó. Vuelve a iniciar sesión.');
export const forbidden = () =>
  new AppError(403, 'forbidden', 'Tu usuario no tiene permiso para esta acción.');

/** Usuarios, contraseñas y sesiones del cotizador. */
export class AuthService {
  constructor(
    private readonly db: Database,
    private readonly sessionHours: number,
  ) {}

  countUsers(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  }

  createUser(input: { email: string; name: string; role: UserRole; password: string }): AuthUser {
    const now = new Date().toISOString();
    const id = randomUUID();
    const email = input.email.trim().toLowerCase();
    if (this.db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
      throw new AppError(409, 'conflict', `Ya existe un usuario con el correo ${email}.`);
    this.db
      .prepare(
        `INSERT INTO users (id, email, name, role, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, email, input.name.trim(), input.role, hashPassword(input.password), now, now);
    return this.getUser(id)!;
  }

  getUser(id: string): AuthUser | null {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ? AND disabled_at IS NULL').get(id) as
      UserRow | undefined;
    return row ? toUser(row) : null;
  }

  /**
   * Inicia sesión. El mensaje de error es el mismo si el correo no existe o la contraseña no
   * coincide (no revela qué correos tienen cuenta), y el tiempo de respuesta también.
   */
  login(email: string, password: string): { token: string; user: AuthUser; expiresAt: Date } {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ? AND disabled_at IS NULL')
      .get(email.trim().toLowerCase()) as UserRow | undefined;
    const ok = verifyPassword(password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok) throw new AppError(401, 'invalid_credentials', 'Correo o contraseña incorrectos.');
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.sessionHours * 3_600_000);
    this.db
      .prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(tokenHash(token), row.id, now.toISOString(), expiresAt.toISOString());
    // Limpieza de sesiones vencidas (barata: hay índice por usuario y pocas filas).
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString());
    return { token, user: toUser(row), expiresAt };
  }

  /** Usuario de una sesión vigente, o null si el token no existe, venció o el usuario está inactivo. */
  userForToken(token: string | undefined): AuthUser | null {
    if (!token) return null;
    const row = this.db
      .prepare(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled_at IS NULL`,
      )
      .get(tokenHash(token), new Date().toISOString()) as UserRow | undefined;
    return row ? toUser(row) : null;
  }

  logout(token: string | undefined): void {
    if (token) this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
  }

  /**
   * Cambia la contraseña verificando la actual. Cierra las demás sesiones del usuario (si alguien
   * conocía la contraseña anterior, queda por fuera) y conserva la sesión con la que se cambió.
   */
  changePassword(userId: string, currentToken: string, current: string, next: string): AuthUser {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
    if (!row) throw unauthorized();
    if (!verifyPassword(current, row.password_hash))
      throw new AppError(400, 'invalid_password', 'La contraseña actual no es correcta.');
    if (current === next)
      throw new AppError(400, 'same_password', 'La contraseña nueva debe ser distinta de la actual.');
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(hashPassword(next), now, userId);
    this.db
      .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?')
      .run(userId, tokenHash(currentToken));
    return this.getUser(userId)!;
  }

  /**
   * Cuenta de administrador inicial: se crea SOLO si no hay ningún usuario, con los datos del
   * entorno (ADMIN_EMAIL / ADMIN_PASSWORD). Los demás usuarios los registra la empresa.
   */
  bootstrapAdmin(email: string | undefined, password: string | undefined, log: Logger): void {
    if (this.countUsers() > 0) return;
    if (!email || !password) {
      log.warn(
        'No hay usuarios: define ADMIN_EMAIL y ADMIN_PASSWORD en el entorno para crear el administrador inicial.',
      );
      return;
    }
    const name = email.split('@')[0] ?? 'Administrador';
    this.createUser({ email, name, role: 'admin', password });
    log.info({ email }, 'Administrador inicial creado');
  }
}
