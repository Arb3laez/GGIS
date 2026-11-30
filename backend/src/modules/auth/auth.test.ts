import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { loadConfig } from '../../config';
import { openDatabase, type Database } from '../../db/database';
import { createLogger } from '../../lib/logger';
import { hashPassword, verifyPassword } from './password';

// Credenciales ficticias solo para pruebas.
const ADMIN = { email: 'admin.prueba@ejemplo.com', password: 'clave-inicial-prueba' };
const NEW_PASSWORD = 'otra-clave-segura-123';

let tmp: string;
let db: Database;
let app: ReturnType<typeof createApp>;

function build(env: Record<string, string> = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: tmp,
    LOG_LEVEL: 'silent',
    ADMIN_EMAIL: ADMIN.email,
    ADMIN_PASSWORD: ADMIN.password,
    ...env,
  });
  return createApp({ config, db, log: createLogger('silent', false) });
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ggis-auth-'));
  db = openDatabase(':memory:');
  app = build();
});

afterEach(() => {
  db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Inicia sesión y devuelve la cookie de la sesión. */
async function login(password = ADMIN.password, email = ADMIN.email) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return { res, cookie: res.headers['set-cookie'] as unknown as string[] | undefined };
}

describe('contraseñas', () => {
  it('se guardan con hash y sal propia, y se verifican', () => {
    const a = hashPassword('secreto');
    const b = hashPassword('secreto');
    expect(a).not.toBe(b);
    expect(a).not.toContain('secreto');
    expect(verifyPassword('secreto', a)).toBe(true);
    expect(verifyPassword('otro', a)).toBe(false);
    expect(verifyPassword('secreto', 'formato-raro')).toBe(false);
  });
});

describe('acceso al cotizador', () => {
  it('sin sesión la API responde 401 (salvo salud y acceso)', async () => {
    await request(app).get('/api/quotes').expect(401);
    await request(app).get('/api/health').expect(200);
    await request(app).get('/api/auth/me').expect(401);
  });

  it('crea el administrador inicial una sola vez y entra directo al cotizador', async () => {
    build(); // otro arranque con la misma base: no duplica
    const n = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
    expect(n).toBe(1);
    const { res } = await login();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: ADMIN.email, role: 'admin' });
    expect(JSON.stringify(res.body)).not.toContain('password');
    const cookie = res.headers['set-cookie'] as unknown as string[];
    await request(app).get('/api/quotes').set('Cookie', cookie).expect(200);
  });

  it('la cookie de sesión es HttpOnly y SameSite=Lax, y la base no guarda el token', async () => {
    const { cookie } = await login();
    const c = cookie?.[0] ?? '';
    expect(c).toMatch(/^ggis_sid=/);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    const token = decodeURIComponent(c.split(';')[0]!.split('=')[1]!);
    const rows = db.prepare('SELECT token_hash FROM sessions').all() as Array<{ token_hash: string }>;
    expect(rows.some((r) => r.token_hash === token)).toBe(false);
  });

  it('rechaza contraseña o correo incorrectos con el mismo mensaje', async () => {
    const a = (await login('mala')).res;
    const b = (await login(ADMIN.password, 'nadie@ejemplo.com')).res;
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('cambia la contraseña (opcional): valida y la anterior deja de servir', async () => {
    const { cookie } = await login();
    await request(app)
      .post('/api/auth/password')
      .set('Cookie', cookie!)
      .send({ currentPassword: ADMIN.password, newPassword: 'corta' })
      .expect(422);
    await request(app)
      .post('/api/auth/password')
      .set('Cookie', cookie!)
      .send({ currentPassword: 'mala', newPassword: NEW_PASSWORD })
      .expect(400);
    const ok = await request(app)
      .post('/api/auth/password')
      .set('Cookie', cookie!)
      .send({ currentPassword: ADMIN.password, newPassword: NEW_PASSWORD })
      .expect(200);
    expect(ok.body.email).toBe(ADMIN.email);
    await request(app).get('/api/quotes').set('Cookie', cookie!).expect(200);
    expect((await login()).res.status).toBe(401);
    expect((await login(NEW_PASSWORD)).res.status).toBe(200);
  });

  it('al cerrar sesión la cookie deja de servir', async () => {
    const { cookie } = await login();
    await request(app).get('/api/quotes').set('Cookie', cookie!).expect(200);
    await request(app).post('/api/auth/logout').set('Cookie', cookie!).expect(204);
    await request(app).get('/api/quotes').set('Cookie', cookie!).expect(401);
  });

  it('respaldos y configuración solo para administradores', async () => {
    const { AuthService } = await import('./auth.service');
    new AuthService(db, 12).createUser({
      email: 'comercial@ejemplo.com',
      name: 'Comercial',
      role: 'comercial',
      password: NEW_PASSWORD,
    });
    const { cookie } = await login(NEW_PASSWORD, 'comercial@ejemplo.com');
    await request(app).get('/api/quotes').set('Cookie', cookie!).expect(200);
    await request(app).get('/api/backup/export').set('Cookie', cookie!).expect(403);
    await request(app).put('/api/settings/company').set('Cookie', cookie!).send({}).expect(403);
    await request(app).get('/api/settings/company').set('Cookie', cookie!).expect(200);
  });
});
