import path from 'node:path';
import { z } from 'zod';

/**
 * Configuración tipada y validada al arrancar. Si falta algo obligatorio, el proceso no inicia
 * (falla rápido en vez de fallar a mitad de una petición).
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATA_DIR: z.string().default('./data'),
  WEB_DIST_DIR: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-opus-5-5'),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default('gpt-5'),
  OPENAI_IMAGE_MODEL: z.string().default('gpt-image-1.5'),
  GOOGLE_MAPS_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM_NAME: z.string().default('G&G Innova Solutions'),
  MAIL_BCC: z.string().optional(),
  OFFERS_DIR: z.string().optional(),
  EXCHANGE_RATE_TTL_MIN: z.coerce.number().min(1).default(60),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(50).default(10),
});

export type AppConfig = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración inválida: ${issues}`);
  }
  const e = parsed.data;
  const dataDir = path.resolve(e.DATA_DIR);
  return {
    env: e.NODE_ENV,
    isProduction: e.NODE_ENV === 'production',
    host: e.HOST,
    port: e.API_PORT,
    corsOrigins: e.CORS_ORIGINS,
    logLevel: e.LOG_LEVEL,
    dataDir,
    databaseFile: path.join(dataDir, 'cotizador.sqlite'),
    attachmentsDir: path.join(dataDir, 'attachments'),
    webDistDir: e.WEB_DIST_DIR ? path.resolve(e.WEB_DIST_DIR) : undefined,
    ai: {
      // Vacío = extracción con IA deshabilitada (se usa el lector de texto del PDF).
      apiKey: e.ANTHROPIC_API_KEY?.trim() || undefined,
      model: e.ANTHROPIC_MODEL,
    },
    research: {
      // Vacío = investigación de clientes con IA deshabilitada (quedan los botones de Google).
      apiKey: e.OPENAI_API_KEY?.trim() || undefined,
      model: e.OPENAI_MODEL,
      imageModel: e.OPENAI_IMAGE_MODEL,
    },
    // Vacío = sin mapa de Google en la oferta (queda el enlace a Google Maps).
    googleMapsKey: e.GOOGLE_MAPS_API_KEY?.trim() || undefined,
    mail: {
      // Vacío = envío deshabilitado (queda "Abrir en mi correo"). Debe ser el SMTP del hosting del
      // dominio (Colhost): el DMARC de ggis.com.co rechaza correos enviados desde otro servidor.
      host: e.SMTP_HOST?.trim() || undefined,
      port: e.SMTP_PORT,
      user: e.SMTP_USER?.trim() || undefined,
      pass: e.SMTP_PASS || undefined,
      fromName: e.MAIL_FROM_NAME,
      // Copia oculta de cada envío (el SMTP no guarda copia en "Enviados"); por defecto, el remitente.
      bcc: e.MAIL_BCC?.trim() || e.SMTP_USER?.trim() || undefined,
    },
    // Carpeta donde se guardan las ofertas (en Docker, la carpeta de Dropbox montada). Vacía = deshabilitado.
    offersDir: e.OFFERS_DIR?.trim() ? path.resolve(e.OFFERS_DIR.trim()) : undefined,
    exchangeRateTtlMs: e.EXCHANGE_RATE_TTL_MIN * 60_000,
    maxUploadBytes: e.MAX_UPLOAD_MB * 1024 * 1024,
  };
}
