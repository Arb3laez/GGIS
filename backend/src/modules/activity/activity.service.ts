import { randomUUID } from 'node:crypto';
import {
  addDaysIso,
  findStage,
  pendingFollowUps,
  QUOTE_STATUS_LABELS,
  SEND_STATUS_LABELS,
  UPCOMING_FOLLOW_UP_DAYS,
  type ActivityItem,
  type ActivityType,
  type AuthUser,
  type FollowUpNotice,
  type NotificationsFeed,
  type Quote,
  type QuoteSummary,
} from '@ggis/domain';
import type { Database } from '../../db/database';

/** Quién hizo la acción (null = el sistema, p. ej. en pruebas o procesos automáticos). */
export type Actor = Pick<AuthUser, 'id' | 'name'> | null;

/** Cotización a la que se refiere el evento (se copia número y cliente). */
type QuoteRef = Pick<Quote, 'id' | 'number'> & { clientName?: string };

interface Row {
  id: string;
  type: ActivityType;
  quote_id: string | null;
  quote_number: string | null;
  client_name: string | null;
  message: string;
  actor_name: string;
  created_at: string;
  read: number;
}

/** Ediciones seguidas de la misma persona en la misma cotización se agrupan en un solo evento. */
const EDIT_COALESCE_MS = 10 * 60_000;
const FEED_LIMIT = 80;

const ddmmyyyy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const clientOf = (q: Quote) => q.client.name.trim() || q.client.project.trim() || '(sin cliente)';

/**
 * Historial de actividad del cotizador (lo que muestra la campana): qué pasó con cada cotización,
 * quién lo hizo y cuándo, y qué eventos ya vio cada usuario.
 */
export class ActivityService {
  constructor(private readonly db: Database) {}

  record(type: ActivityType, message: string, actor: Actor, quote?: QuoteRef): void {
    const now = new Date();
    if (type === 'quote_edited' && quote && actor) {
      // Varias ediciones seguidas = un solo «editó la cotización» con la hora de la última.
      const last = this.db
        .prepare(
          `SELECT id, created_at FROM activity
           WHERE type = 'quote_edited' AND quote_id = ? AND actor_id = ?
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(quote.id, actor.id) as { id: string; created_at: string } | undefined;
      if (last && now.getTime() - Date.parse(last.created_at) < EDIT_COALESCE_MS) {
        this.db
          .prepare('UPDATE activity SET created_at = ?, message = ? WHERE id = ?')
          .run(now.toISOString(), message, last.id);
        // Vuelve a «sin ver» para los demás.
        this.db
          .prepare('DELETE FROM activity_reads WHERE activity_id = ? AND user_id <> ?')
          .run(last.id, actor.id);
        return;
      }
    }
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO activity (id, type, quote_id, quote_number, client_name, message, actor_id, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        type,
        quote?.id ?? null,
        quote?.number ?? null,
        quote?.clientName ?? null,
        message,
        actor?.id ?? null,
        actor?.name ?? 'Sistema',
        now.toISOString(),
      );
    // Las acciones propias no son novedad para quien las hizo.
    if (actor)
      this.db
        .prepare('INSERT INTO activity_reads (user_id, activity_id, read_at) VALUES (?, ?, ?)')
        .run(actor.id, id, now.toISOString());
  }

  /** Atajo para eventos de una cotización completa. */
  recordQuote(type: ActivityType, message: string, actor: Actor, q: Quote): void {
    this.record(type, message, actor, { id: q.id, number: q.number, clientName: clientOf(q) });
  }

  /**
   * Compara la cotización antes y después de guardarla y registra lo importante: estado, etapa,
   * envío y seguimiento por separado; cualquier otro cambio como «editó la cotización».
   */
  recordChanges(before: Quote, after: Quote, actor: Actor): void {
    let specific = false;
    if (before.status !== after.status) {
      specific = true;
      this.recordQuote(
        'status_changed',
        `cambió el estado de «${QUOTE_STATUS_LABELS[before.status]}» a «${QUOTE_STATUS_LABELS[after.status]}»`,
        actor,
        after,
      );
    }
    if ((before.stage ?? null) !== (after.stage ?? null)) {
      specific = true;
      const label = after.stage ? (findStage(after.stage)?.label ?? after.stage) : 'sin etapa';
      this.recordQuote('stage_changed', `pasó a la etapa «${label}»`, actor, after);
    }
    const sentBefore = before.followUp.sendStatus ?? null;
    const sentAfter = after.followUp.sendStatus ?? null;
    if (sentBefore !== sentAfter) {
      specific = true;
      this.recordQuote(
        'send_status_changed',
        sentAfter
          ? `marcó la oferta como «${SEND_STATUS_LABELS[sentAfter]}»`
          : 'quitó el estado de envío de la oferta',
        actor,
        after,
      );
    }
    if ((before.nextFollowUp ?? null) !== (after.nextFollowUp ?? null)) {
      specific = true;
      this.recordQuote(
        'follow_up_set',
        after.nextFollowUp
          ? `programó el seguimiento para el ${ddmmyyyy(after.nextFollowUp)}`
          : 'quitó la fecha de seguimiento',
        actor,
        after,
      );
    }
    // El resto del contenido (ítems, precios, textos…): ¿cambió algo más?
    const rest = (q: Quote) =>
      JSON.stringify({
        ...q,
        id: undefined,
        number: undefined,
        version: undefined,
        createdAt: undefined,
        updatedAt: undefined,
        status: undefined,
        stage: undefined,
        stageUpdatedOn: undefined,
        nextFollowUp: undefined,
        followUp: { ...q.followUp, sendStatus: undefined },
      });
    if (rest(before) !== rest(after) || !specific)
      this.recordQuote('quote_edited', 'editó la cotización', actor, after);
  }

  /** Historial para la campana, con lo que el usuario ya vio, más los seguimientos pendientes. */
  feed(user: Actor, quotes: QuoteSummary[], todayIso: string, emailConnected: boolean): NotificationsFeed {
    const rows = this.db
      .prepare(
        `SELECT a.*, CASE WHEN r.user_id IS NULL THEN 0 ELSE 1 END AS read
         FROM activity a
         LEFT JOIN activity_reads r ON r.activity_id = a.id AND r.user_id = ?
         ORDER BY a.created_at DESC LIMIT ?`,
      )
      .all(user?.id ?? '', FEED_LIMIT) as unknown as Row[];
    const activity: ActivityItem[] = rows.map((r) => ({
      id: r.id,
      type: r.type,
      quoteId: r.quote_id,
      quoteNumber: r.quote_number,
      clientName: r.client_name,
      message: r.message,
      actorName: r.actor_name,
      createdAt: r.created_at,
      read: r.read === 1 || !user,
    }));
    const unread = user
      ? (
          this.db
            .prepare(
              `SELECT COUNT(*) AS n FROM activity a
               WHERE NOT EXISTS (SELECT 1 FROM activity_reads r WHERE r.activity_id = a.id AND r.user_id = ?)`,
            )
            .get(user.id) as { n: number }
        ).n
      : 0;

    // Seguimientos: vencidos (o sin fecha y ya pasaron los días de espera) y los de los próximos días.
    const overdue: FollowUpNotice[] = pendingFollowUps(quotes, todayIso).map((f) => ({
      quoteId: f.id,
      quoteNumber: f.number,
      clientName: f.clientName,
      projectName: f.projectName,
      date: f.nextFollowUp,
      overdue: true,
    }));
    const until = addDaysIso(todayIso, UPCOMING_FOLLOW_UP_DAYS);
    const upcoming: FollowUpNotice[] = quotes
      .filter(
        (q) =>
          (q.status === 'sent' || q.status === 'negotiating') &&
          !!q.nextFollowUp &&
          q.nextFollowUp > todayIso &&
          q.nextFollowUp <= until,
      )
      .sort((a, b) => a.nextFollowUp!.localeCompare(b.nextFollowUp!))
      .map((q) => ({
        quoteId: q.id,
        quoteNumber: q.number,
        clientName: q.clientName,
        projectName: q.projectName,
        date: q.nextFollowUp,
        overdue: false,
      }));

    return {
      activity,
      followUps: [...overdue, ...upcoming],
      badge: unread + overdue.length,
      emailConnected,
    };
  }

  /** Marca como vistos los eventos indicados (o todos) para el usuario. */
  markRead(userId: string, ids: string[] | 'all'): void {
    const now = new Date().toISOString();
    if (ids === 'all') {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO activity_reads (user_id, activity_id, read_at)
           SELECT ?, id, ? FROM activity`,
        )
        .run(userId, now);
      return;
    }
    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO activity_reads (user_id, activity_id, read_at)
       SELECT ?, id, ? FROM activity WHERE id = ?`,
    );
    for (const id of ids) stmt.run(userId, now, id);
  }
}
