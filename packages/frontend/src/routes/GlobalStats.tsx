import { useGlobalStats, useHealth } from '../api/client.js';

function fmtTs(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function GlobalStats() {
  const stats = useGlobalStats();
  const health = useHealth();

  if (stats.isLoading) return <div className="loading">Loading…</div>;
  if (stats.error) return <div className="error">Failed to load stats.</div>;
  const s = stats.data!;

  return (
    <div className="stats-page">
      <h1>Global stats</h1>
      <div className="stat-grid">
        <div className="stat-tile">
          <div className="stat-label">Islands tracked</div>
          <div className="stat-value">{s.totalIslands.toLocaleString()}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Creators</div>
          <div className="stat-value">{s.totalCreators.toLocaleString()}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Players right now</div>
          <div className="stat-value">{s.totalCcuNow.toLocaleString()}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Minutes played (24h)</div>
          <div className="stat-value">{s.totalMinutes24h.toLocaleString()}</div>
        </div>
      </div>
      <h2>Ingestion</h2>
      <table className="data-table">
        <thead>
          <tr>
            <th>Job</th>
            <th>Last ok</th>
            <th>Lag</th>
            <th>Status</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {s.jobs.map((j) => (
            <tr key={j.job}>
              <td><code>{j.job}</code></td>
              <td>{fmtTs(j.lastRunAt)}</td>
              <td>{j.lagSeconds !== null ? `${j.lagSeconds}s` : '—'}</td>
              <td className={j.ok ? 'pill ok' : 'pill bad'}>{j.ok ? 'ok' : 'failed'}</td>
              <td className="muted">{j.note ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {health.data && !health.data.ok && (
        <p className="warn">Service marked degraded — one or more jobs are lagging.</p>
      )}
    </div>
  );
}
