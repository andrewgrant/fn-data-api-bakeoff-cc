import { useParams, Link } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useIsland, useIslandHistory, useRelatedIslands } from '../api/client.js';
import { CCUChart } from '../components/CCUChart.js';
import { IslandThumb } from '../components/IslandThumb.js';
import { fmtCompact, fmtNum, fmtAgo, fmtTs } from '../lib/format.js';
import type { HistoryWindow } from '@fn/shared';

const WINDOWS: { key: HistoryWindow; label: string }[] = [
  { key: '1h', label: '1 H' },
  { key: '1d', label: '1 D' },
  { key: '1w', label: '1 W' },
  { key: '30d', label: '30 D' },
];

export function IslandDetail() {
  const { code } = useParams<{ code: string }>();
  const island = useIsland(code);
  const [win, setWin] = useState<HistoryWindow>('1d');
  const ccu = useIslandHistory(code, win, 'ccu');
  const playsDaily = useIslandHistory(code, '30d', 'plays');
  const related = useRelatedIslands(code, 6);

  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(t);
  }, [copied]);

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      /* ignore */
    }
  };

  if (island.isLoading) return <div className="loading">Loading island…</div>;
  if (island.error || !island.data || !('code' in island.data)) {
    return (
      <div className="error-page">
        <h1>Island not found</h1>
        <p>We don't have <code>{code}</code> in our catalog yet.</p>
        <Link to="/">Back to directory</Link>
      </div>
    );
  }
  const i = island.data;

  return (
    <div className="island-detail">
      <header className="detail-header">
        <IslandThumb code={i.code} title={i.title} size={120} />
        <div className="detail-meta">
          <h1>{i.title || '(untitled)'}</h1>
          <div className="detail-sub">
            <code className="code-chip" onClick={copyCode} title="Click to copy">
              {i.code}
              <span className="muted">{copied ? ' ✓ copied' : ' ⧉'}</span>
            </code>
            {i.creatorCode && (
              <>
                <span>by </span>
                <Link to={`/creator/${encodeURIComponent(i.creatorCode)}`}>{i.creatorCode}</Link>
              </>
            )}
            {i.createdIn && <span className="muted">· {i.createdIn}</span>}
          </div>
          <div className="tags">
            {i.tags.map((t) => (
              <Link key={t} to={`/?tags=${encodeURIComponent(t)}`} className="pill tag">
                {t}
              </Link>
            ))}
          </div>
        </div>
      </header>

      <section className="stat-grid">
        <div className="stat-tile">
          <div className="stat-label">Players right now</div>
          <div className="stat-value">{fmtNum(i.currentCcu)}</div>
          <div className="stat-foot muted">{fmtAgo(i.currentCcuTs ?? null)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">24-hour peak</div>
          <div className="stat-value">{fmtNum(i.peakCcu24h)}</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">All-time peak</div>
          <div className="stat-value">{fmtNum(i.peakCcuAlltime)}</div>
          <div className="stat-foot muted">since we started tracking</div>
        </div>
        <div className="stat-tile">
          <div className="stat-label">Minutes played (24h)</div>
          <div className="stat-value">{fmtCompact(i.minutes24h)}</div>
        </div>
      </section>

      <section className="chart-section">
        <div className="chart-toolbar">
          <h2>Concurrent players</h2>
          <div className="seg">
            {WINDOWS.map((w) => (
              <button
                key={w.key}
                className={win === w.key ? 'active' : ''}
                onClick={() => setWin(w.key)}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>
        {ccu.isLoading ? (
          <div className="loading">Loading chart…</div>
        ) : (
          <CCUChart
            points={ccu.data?.points ?? []}
            label="Players"
            yFormatter={(n) => fmtCompact(n)}
          />
        )}
      </section>

      <section className="chart-section">
        <div className="chart-toolbar">
          <h2>Daily plays (30 d)</h2>
        </div>
        <CCUChart points={playsDaily.data?.points ?? []} label="Plays" yFormatter={fmtCompact} height={200} />
      </section>

      <section>
        <h2>Other islands like this</h2>
        {related.data && related.data.rows.length > 0 ? (
          <div className="related-row">
            {related.data.rows.map((r) => (
              <Link key={r.code} to={`/island/${encodeURIComponent(r.code)}`} className="related-card">
                <IslandThumb code={r.code} title={r.title} size={64} />
                <div className="related-meta">
                  <div className="related-title">{r.title || '(untitled)'}</div>
                  <div className="muted">
                    {fmtCompact(r.currentCcu)} now · {fmtCompact(r.peakCcu24h)} 24h
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <p className="muted">Nothing similar tracked yet.</p>
        )}
      </section>

      <section className="data-source">
        <p className="muted">
          Last refreshed {fmtTs(i.lastRefreshedAt)}. Data via the official Fortnite Data API.
        </p>
      </section>
    </div>
  );
}
