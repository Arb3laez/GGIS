import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  Bell,
  CalendarClock,
  CheckCheck,
  Copy,
  FilePlus2,
  FolderSync,
  Mail,
  MailCheck,
  Paperclip,
  PencilLine,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ActivityItem, ActivityType, FollowUpNotice } from '@ggis/domain';
import { notificationKeys, notificationsApi, useNotifications } from '../../api/notifications';
import './notifications.css';

const ICON: Record<ActivityType, ReactNode> = {
  quote_created: <FilePlus2 size={15} />,
  quote_edited: <PencilLine size={15} />,
  status_changed: <ArrowRightLeft size={15} />,
  stage_changed: <ArrowRightLeft size={15} />,
  send_status_changed: <MailCheck size={15} />,
  follow_up_set: <CalendarClock size={15} />,
  quote_duplicated: <Copy size={15} />,
  quote_superseded: <Copy size={15} />,
  quote_deleted: <Trash2 size={15} />,
  attachment_added: <Paperclip size={15} />,
  attachment_removed: <Paperclip size={15} />,
  offer_email_opened: <Send size={15} />,
  offer_email_sent: <MailCheck size={15} />,
  offer_saved: <FolderSync size={15} />,
  dropbox_package: <FolderSync size={15} />,
  backup_imported: <Upload size={15} />,
};

type Tab = 'all' | 'followups' | 'email';

/** Eventos de correo (pestaña Correo). */
const EMAIL_TYPES = new Set<ActivityType>(['offer_email_sent', 'offer_email_opened', 'send_status_changed']);

/** «hace 5 min», «hace 3 h», «ayer», o la fecha. */
function when(iso: string): string {
  const diff = Date.now() - Date.parse(iso);
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  if (h < 48) return 'ayer';
  return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

const ddmm = (iso: string) => iso.slice(5).split('-').reverse().join('/');

/**
 * Campana de la barra superior: historial de lo que pasa con las cotizaciones (quién y cuándo),
 * seguimientos vencidos y próximos, y el espacio para las notificaciones de correo.
 */
export function NotificationsBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data, refetch } = useNotifications();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('all');
  const box = useRef<HTMLDivElement>(null);
  const badge = data?.badge ?? 0;
  const overdue = data?.followUps.filter((f) => f.overdue).length ?? 0;
  const unread = data?.activity.filter((a) => !a.read).length ?? 0;
  const emailItems = data?.activity.filter((a) => EMAIL_TYPES.has(a.type)) ?? [];
  const emailUnread = emailItems.filter((a) => !a.read).length;

  useEffect(() => {
    if (!open) return;
    void refetch();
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
  }, [open, refetch]);

  async function markRead(ids: string[] | 'all') {
    if (ids !== 'all' && !ids.length) return;
    await notificationsApi.markRead(ids === 'all' ? { all: true } : { ids }).catch(() => undefined);
    void qc.invalidateQueries({ queryKey: notificationKeys.feed });
  }

  function openActivity(a: ActivityItem) {
    if (!a.read) void markRead([a.id]);
    setOpen(false);
    if (a.quoteId && a.type !== 'quote_deleted') navigate(`/quotes/${a.quoteId}`);
  }

  /** Una fila del historial: quién, qué, cotización y hace cuánto. */
  function renderActivity(a: ActivityItem) {
    return (
      <li key={a.id}>
        <button
          type="button"
          className={`notif__item${a.read ? '' : ' is-unread'}`}
          onClick={() => openActivity(a)}
        >
          <span className={`notif__icon notif__icon--${a.type}`}>{ICON[a.type]}</span>
          <span className="notif__text">
            <span>
              <b>{a.actorName}</b> {a.message}
            </span>
            {a.quoteNumber ? (
              <span className="notif__meta">
                {a.quoteNumber}
                {a.clientName ? ` · ${a.clientName}` : ''}
              </span>
            ) : null}
          </span>
          <span className="notif__time">{when(a.createdAt)}</span>
        </button>
      </li>
    );
  }

  function openFollowUp(f: FollowUpNotice) {
    setOpen(false);
    navigate(`/quotes/${f.quoteId}#cliente`);
  }

  return (
    <div className="notif" ref={box}>
      <button
        type="button"
        className="btn icon-btn notif__bell"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={badge ? `Notificaciones: ${badge} sin ver` : 'Notificaciones'}
        title="Historial y seguimientos"
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={17} />
        {badge ? <span className="notif__count">{badge > 99 ? '99+' : badge}</span> : null}
      </button>

      {open ? (
        <div className="notif__pop" role="dialog" aria-label="Notificaciones">
          <div className="notif__head">
            <b>Notificaciones</b>
            <button
              type="button"
              className="notif__link"
              disabled={!unread}
              onClick={() => void markRead('all')}
            >
              <CheckCheck size={14} /> Marcar todo como leído
            </button>
          </div>
          <div className="notif__tabs" role="tablist">
            {(
              [
                ['all', 'Todo', unread],
                ['followups', 'Seguimientos', overdue],
                ['email', 'Correo', emailUnread],
              ] as const
            ).map(([key, label, n]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={tab === key ? 'is-on' : ''}
                onClick={() => setTab(key)}
              >
                {label}
                {n ? <span className="notif__pill">{n}</span> : null}
              </button>
            ))}
          </div>

          <div className="notif__body">
            {!data ? <div className="notif__empty">Cargando…</div> : null}

            {data && tab === 'all' ? (
              data.activity.length ? (
                <ul className="notif__list">{data.activity.map(renderActivity)}</ul>
              ) : (
                <div className="notif__empty">Aún no hay actividad registrada.</div>
              )
            ) : null}

            {data && tab === 'followups' ? (
              data.followUps.length ? (
                <ul className="notif__list">
                  {data.followUps.map((f) => (
                    <li key={f.quoteId}>
                      <button
                        type="button"
                        className={`notif__item${f.overdue ? ' is-overdue' : ''}`}
                        onClick={() => openFollowUp(f)}
                      >
                        <span className="notif__icon notif__icon--follow">
                          <CalendarClock size={15} />
                        </span>
                        <span className="notif__text">
                          <span>
                            <b>{f.clientName || '(sin cliente)'}</b>
                          </span>
                          <span className="notif__meta">
                            {f.quoteNumber}
                            {f.projectName ? ` · ${f.projectName}` : ''}
                          </span>
                        </span>
                        <span className={`notif__due${f.overdue ? ' is-overdue' : ''}`}>
                          {f.overdue ? (f.date ? `Venció ${ddmm(f.date)}` : 'Sin respuesta') : ddmm(f.date!)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="notif__empty">No hay seguimientos vencidos ni para los próximos días.</div>
              )
            ) : null}

            {data && tab === 'email' ? (
              emailItems.length ? (
                <ul className="notif__list">{emailItems.map(renderActivity)}</ul>
              ) : (
                <div className="notif__email">
                  <span className="notif__email-icon">
                    <Mail size={22} />
                  </span>
                  {data.emailConnected ? (
                    <>
                      <b>Aún no hay envíos</b>
                      <p>
                        Aquí quedan las ofertas enviadas desde el cotizador con «Enviar con el PDF»: a quién,
                        quién la envió y cuándo.
                      </p>
                    </>
                  ) : (
                    <>
                      <b>Correo sin configurar</b>
                      <p>
                        Cuando se configure el correo de la empresa (SMTP en el .env), aquí verás las ofertas
                        enviadas desde el cotizador.
                      </p>
                      <p className="notif__hint">
                        Por ahora el historial registra cuando se abre el correo de la oferta (pestaña
                        «Todo»).
                      </p>
                    </>
                  )}
                </div>
              )
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
