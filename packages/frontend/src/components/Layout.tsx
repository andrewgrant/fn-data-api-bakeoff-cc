import { Link, NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useGlobalStats } from '../api/client.js';

function fmtAgo(epochSec: number | null): string {
  if (!epochSec) return 'never';
  const s = Math.floor(Date.now() / 1000) - epochSec;
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function Layout({ children }: { children: ReactNode }) {
  const stats = useGlobalStats();
  const lastIngest =
    stats.data?.jobs
      .map((j) => j.lastRunAt ?? 0)
      .reduce((a, b) => Math.max(a, b), 0) ?? null;

  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden />
          <span>FN Islands</span>
        </Link>
        <nav className="nav">
          <NavLink to="/" end>Islands</NavLink>
          <NavLink to="/creators">Creators</NavLink>
          <NavLink to="/tags">Tags</NavLink>
          <NavLink to="/stats">Stats</NavLink>
        </nav>
      </header>
      <main className="main">{children}</main>
      <footer className="footer">
        <span>Data via the official Fortnite Data API.</span>
        <span>Last ingest: {fmtAgo(lastIngest && lastIngest > 0 ? lastIngest : null)}</span>
      </footer>
    </div>
  );
}
