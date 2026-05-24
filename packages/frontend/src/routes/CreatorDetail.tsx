import { useParams, Link } from 'react-router-dom';
import { useCreator } from '../api/client.js';
import { IslandsTable } from '../components/IslandsTable.js';
import { fmtCompact, fmtNum } from '../lib/format.js';
import { useState } from 'react';
import type { IslandSort } from '@fn/shared';

export function CreatorDetail() {
  const { code } = useParams<{ code: string }>();
  const q = useCreator(code);
  const [sort, setSort] = useState<IslandSort>('players_now');

  if (q.isLoading) return <div className="loading">Loading creator…</div>;
  if (q.error || !q.data || !q.data.creator) {
    return (
      <div className="error-page">
        <h1>Creator not found</h1>
        <p>We don't have <code>{code}</code> in our catalog.</p>
        <Link to="/creators">Back to creators</Link>
      </div>
    );
  }

  const c = q.data.creator;
  const islands = [...q.data.islands].sort((a, b) => {
    const pick = (i: typeof a): number => {
      switch (sort) {
        case 'peak_24h': return i.peakCcu24h ?? 0;
        case 'peak_alltime': return i.peakCcuAlltime ?? 0;
        case 'plays_24h': return i.plays24h ?? 0;
        case 'players_24h': return i.uniquePlayers24h ?? 0;
        case 'minutes_24h': return i.minutes24h ?? 0;
        case 'favorites_24h': return i.favorites24h ?? 0;
        case 'players_now':
        default: return i.currentCcu ?? 0;
      }
    };
    return pick(b) - pick(a);
  });

  return (
    <div>
      <h1>{c.creatorCode}</h1>
      <p className="muted">
        {fmtNum(c.islandCount)} islands · {fmtCompact(c.totalCcuNow)} players right now ·{' '}
        {fmtCompact(c.totalMinutes24h)} min played (24h)
      </p>
      <section className="stat-grid">
        <div className="stat-tile">
          <div className="stat-label">Islands</div>
          <div className="stat-value">{fmtNum(c.islandCount)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Players right now</div>
          <div className="stat-value">{fmtNum(c.totalCcuNow)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">24h Players</div>
          <div className="stat-value">{fmtCompact(c.totalPlayers24h)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">24h Minutes</div>
          <div className="stat-value">{fmtCompact(c.totalMinutes24h)}</div>
        </div>
      </section>
      <h2>Islands</h2>
      <IslandsTable rows={islands} sort={sort} dir="desc" onSort={setSort} />
    </div>
  );
}
