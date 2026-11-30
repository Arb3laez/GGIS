import { useQuery } from '@tanstack/react-query';
import type { AuthUser, ChangePasswordRequest, LoginRequest } from '@ggis/domain';
import { ApiError, http } from './http';

export const authKeys = { me: ['auth', 'me'] as const };

export const authApi = {
  login: (body: LoginRequest) => http.post<AuthUser>('/api/auth/login', body),
  logout: () => http.post<void>('/api/auth/logout'),
  changePassword: (body: ChangePasswordRequest) => http.post<AuthUser>('/api/auth/password', body),
};

/** Usuario con sesión iniciada; null si no hay sesión (401). */
export function useMe() {
  return useQuery({
    queryKey: authKeys.me,
    queryFn: async () => {
      try {
        return await http.get<AuthUser>('/api/auth/me');
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    retry: false,
    staleTime: 5 * 60_000,
  });
}
