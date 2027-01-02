import { Toaster } from 'sonner';
import { HomePage } from '@/pages/home/home-page';
import { createBrowserRouter, Outlet, useRouteError } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ChatPage } from '@/pages/chat/chat-page';
import { ContactPage } from '@/pages/contact/contact-page';
import { NotFoundPage } from '@/pages/error/not-found-page';
import { ErrorPage } from '@/pages/error/error-page';
import { ThemeProvider } from '@/components/ui/theme-provider';
import { UserProvider } from '@/components/core/user-provider';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { Suspense, type ReactNode } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { AppSidebar } from '@/components/core/app-sidebar';
import { BASE_URL } from '@/constants/constants';
import { WaveLoaderScreen } from '@/components/ui/wave-loader';
import { AboutPage } from '@/pages/about/about-page';
import { useDocumentTitle } from '@/hooks/use-document-title';

function Providers({ children }: { children: ReactNode }) {
  return (
    <div className="font-inter">
      <ThemeProvider>
        <ErrorBoundary
          fallbackRender={({ error, resetErrorBoundary }) => (
            <ErrorPage
              error={error instanceof Error ? error : undefined}
              resetError={resetErrorBoundary}
            />
          )}
        >
          <Suspense fallback={<WaveLoaderScreen />}>
            <UserProvider>
              <SidebarProvider defaultOpen={false}>{children}</SidebarProvider>
            </UserProvider>
          </Suspense>
        </ErrorBoundary>
      </ThemeProvider>
    </div>
  );
}

function AppLayout() {
  useDocumentTitle();

  return (
    <>
      <Toaster position="top-center" />
      <AppSidebar />
      <SidebarInset>
        <Outlet />
      </SidebarInset>
    </>
  );
}

function RouteErrorPage() {
  const error = useRouteError();
  return <ErrorPage error={error instanceof Error ? error : undefined} />;
}

// A data router listens to the history as soon as it is created, so a Back
// press while the app is still loading is not lost.
const router = createBrowserRouter(
  [
    {
      element: <AppLayout />,
      errorElement: <RouteErrorPage />,
      children: [
        { path: '/', element: <HomePage /> },
        { path: '/chat/:id', element: <ChatPage /> },
        { path: '/contact', element: <ContactPage /> },
        { path: '/about', element: <AboutPage /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  { basename: BASE_URL || '/' }
);

function App() {
  return (
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  );
}

export default App;
