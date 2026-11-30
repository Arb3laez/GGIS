import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { Layout } from './Layout';
import { LOGIN_PATH, LoginRoute, RequireAuth, SessionWatcher } from './features/auth/AuthGate';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { QuoteEditorPage } from './features/editor/QuoteEditorPage';
import { OfferPage } from './features/offer/OfferPage';
import { QuotesListPage } from './features/quotes/QuotesListPage';
import { SettingsPage } from './features/settings/SettingsPage';
import { ConfirmProvider } from './shared/confirm';
import { ToastProvider } from './shared/feedback';
// Manrope servida por la propia app (no desde Google): así el PDF de la oferta la puede incrustar.
import '@fontsource/manrope/latin-300.css';
import '@fontsource/manrope/latin-400.css';
import '@fontsource/manrope/latin-500.css';
import '@fontsource/manrope/latin-600.css';
import '@fontsource/manrope/latin-700.css';
import '@fontsource/manrope/latin-800.css';
import './styles/tokens.css';
import './styles/gyg.css';
import './styles/global.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } },
});

const router = createBrowserRouter([
  // Acceso: pública. Si ya hay sesión, redirige al cotizador.
  { path: LOGIN_PATH, element: <LoginRoute /> },
  // Todo el cotizador exige sesión (solo usuarios registrados).
  {
    element: (
      <RequireAuth>
        <Layout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'quotes', element: <QuotesListPage /> },
      { path: 'quotes/new', element: <QuoteEditorPage /> },
      { path: 'quotes/:id', element: <QuoteEditorPage /> },
      { path: 'quotes/:id/offer', element: <OfferPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ConfirmProvider>
          <SessionWatcher />
          <RouterProvider router={router} />
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
