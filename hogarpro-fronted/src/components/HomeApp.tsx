import { lazy, Suspense, type ReactNode } from 'react';
import { I18nProvider } from '../i18n/I18n';
import AppShell from './AppShell';
import { Home } from './Home';
import { Skeleton } from './UI';
import type { HomeData } from '../lib/home-data';

const HomeDashboard = lazy(() => import('./HomeDashboard'));

export default function HomeApp({ homeSearch, initialData, migrateHomeCookie }: {
  homeSearch: ReactNode;
  initialData: HomeData;
  migrateHomeCookie: boolean;
}) {
  return (
    <I18nProvider>
      <AppShell initialPath="/" initialSession={initialData.session} migrateHomeCookie={migrateHomeCookie} renderPage={({ user, onAvailability }) =>
        user && user.role !== 'client' ? (
          <Suspense fallback={<Skeleton />}>
            <HomeDashboard user={user} onAvailability={onAvailability} />
          </Suspense>
        ) : <Home user={user} homeSearch={homeSearch} initialData={initialData} />
      } />
    </I18nProvider>
  );
}
