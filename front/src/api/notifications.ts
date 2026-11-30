import { useQuery } from '@tanstack/react-query';
import type { ClientActivityType, MarkReadRequest, NotificationsFeed } from '@ggis/domain';
import { http } from './http';

export const notificationKeys = { feed: ['notifications'] as const };

export const notificationsApi = {
  feed: () => http.get<NotificationsFeed>('/api/notifications'),
  markRead: (body: MarkReadRequest) => http.post<void>('/api/notifications/read', body),
  /** Avisa una acción que pasa en el navegador (abrir el correo, paquete Dropbox). */
  quoteEvent: (quoteId: string, type: ClientActivityType) =>
    http.post<void>(`/api/quotes/${quoteId}/events`, { type }),
};

/** Historial de la campana; se actualiza solo cada 45 s para ver lo que hacen los demás. */
export function useNotifications() {
  return useQuery({
    queryKey: notificationKeys.feed,
    queryFn: notificationsApi.feed,
    refetchInterval: 45_000,
    staleTime: 10_000,
  });
}
