import { Routes, Route, Link, useRouteError, isRouteErrorResponse } from 'react-router-dom';
import { Suspense, type ReactNode } from 'react';
import { Layout } from './components/Layout.js';
import { IslandsList } from './routes/IslandsList.js';
import { IslandDetail } from './routes/IslandDetail.js';
import { CreatorDetail } from './routes/CreatorDetail.js';
import { CreatorsList } from './routes/CreatorsList.js';
import { TagsList } from './routes/TagsList.js';
import { GlobalStats } from './routes/GlobalStats.js';
import { NotFound } from './routes/NotFound.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';

function Page({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<div className="loading">Loading…</div>}>{children}</Suspense>
    </ErrorBoundary>
  );
}

export function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Page><IslandsList /></Page>} />
        <Route path="/island/:code" element={<Page><IslandDetail /></Page>} />
        <Route path="/creator/:code" element={<Page><CreatorDetail /></Page>} />
        <Route path="/creators" element={<Page><CreatorsList /></Page>} />
        <Route path="/tags" element={<Page><TagsList /></Page>} />
        <Route path="/stats" element={<Page><GlobalStats /></Page>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}

export function RouteError() {
  const e = useRouteError();
  const msg = isRouteErrorResponse(e) ? `${e.status} ${e.statusText}` : (e as Error)?.message ?? 'Unknown error';
  return (
    <div className="error-page">
      <h1>Something went wrong</h1>
      <p>{msg}</p>
      <Link to="/">Back home</Link>
    </div>
  );
}
