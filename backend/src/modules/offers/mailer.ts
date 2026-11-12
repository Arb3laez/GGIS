import nodemailer from 'nodemailer';
import type { AppConfig } from '../../config';
import type { Logger } from '../../lib/logger';

export interface OfferEmail {
  to: string[];
  cc: string[];
  subject: string;
  text: string;
  attachments: Array<{ filename: string; content: Buffer; contentType: string }>;
}

/** Envío de correos de la oferta. Se inyecta para poder probar sin un servidor real. */
export interface Mailer {
  enabled: boolean;
  /** Remitente que verá el cliente (vacío si está deshabilitado). */
  from: string;
  send(email: OfferEmail): Promise<{ messageId: string }>;
}

/** Error del servidor de correo, con un mensaje que se le puede mostrar al usuario. */
export class MailError extends Error {}

export function createMailer(config: AppConfig['mail'], log: Logger): Mailer {
  const { host, port, user, pass, fromName, bcc } = config;
  if (!host || !user || !pass) {
    return {
      enabled: false,
      from: '',
      send: () => Promise.reject(new MailError('El envío de correos no está configurado.')),
    };
  }
  const transport = nodemailer.createTransport({
    host,
    port,
    // 465 = SSL directo; 587 = STARTTLS.
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
  });
  const from = `"${fromName.replace(/"/g, '')}" <${user}>`;
  return {
    enabled: true,
    from: user,
    async send(email) {
      try {
        const info = await transport.sendMail({
          from,
          replyTo: user,
          to: email.to,
          cc: email.cc.length ? email.cc : undefined,
          bcc,
          subject: email.subject,
          text: email.text,
          attachments: email.attachments,
        });
        return { messageId: info.messageId };
      } catch (err) {
        // Sin destinatarios ni contenido en el registro (datos de clientes).
        const code = (err as { code?: string; responseCode?: number }).code;
        const responseCode = (err as { responseCode?: number }).responseCode;
        log.warn({ code, responseCode }, 'No se pudo enviar el correo de la oferta');
        throw new MailError(mailErrorMessage(code, responseCode));
      }
    },
  };
}

function mailErrorMessage(code?: string, responseCode?: number): string {
  if (code === 'EAUTH' || responseCode === 535)
    return 'El servidor de correo rechazó el usuario o la contraseña (revisa SMTP_USER y SMTP_PASS).';
  if (code === 'ECONNECTION' || code === 'ETIMEDOUT' || code === 'ESOCKET' || code === 'EDNS')
    return 'No hay conexión con el servidor de correo (revisa SMTP_HOST y SMTP_PORT).';
  if (responseCode && responseCode >= 550)
    return 'El servidor de correo rechazó el envío (revisa la dirección del destinatario).';
  return 'No se pudo enviar el correo. Intenta de nuevo en unos minutos.';
}
