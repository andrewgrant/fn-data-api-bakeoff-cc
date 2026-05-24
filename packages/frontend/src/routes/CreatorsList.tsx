import { useSearchParams, Link } from 'react-router-dom';
import { useCreators } from '../api/client.js';
import { fmtCompact, fmtNum } from '../lib/format.js';
import type { CreatorSort } from '@fn/shared';

const PAGE_SIZE = 50;

const COLS: { key: CreatorSort; label: string; pick: (c: { totalCcuNow: number | null; totalPlayers24h: number | null; totalMinutes24h: number | null; islandCount: number }) => number | null }[] = [
  { key: 'total_ccu_now', label: 'Players Now', pick: (c) => c.totalCcuNow },
  { key: 'total_players_24h', label: '24h Players', pick: (c) => c.totalPlayers24h },
  { key: 'total_minutes_24h', label: '24h Minutes', pick: (c) => c.totalMinutes24h },
  { key: 'island_count', label: 'Islands', pick: (c) => c.islandCount },
];

export function CreatorsList() {
  const [params, setParams] = useSearchParams();
  const sort = (params.get('sort') as CreatorSort) || 'total_ccu_now';
  const offset = Number(params.get('offset') ?? '0') || 0;

  const setSort = (s: CreatorSort) => {
    const next = new URLSearchParams(params);
    next.set('sort', s);
    next.delete('offset');
    setParams(next);
  };

  const setOffset = (o: number) => {
    const next = new URLSearchParams(params);
    if (o > 0) next.set('offset', String(o));
    else next.delete('offset');
    setParams(next);
  };

  const q = useCreators({ sort, limit: PAGE_SIZE, offset });
  const total = q.data?.total ?? 0;

  return (
    <div>
      <h1>Creators</h1>
      <p className="muted">{fmtNum(total)} creators tracked.</p>
      {q.isLoading && <div className="loading">Loading…</div>}
      {q.error && <div className="error">Failed to load.</div>}
      {q.data && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Creator</th>
                {COLS.map((c) => (
                  <th
                    key={c.key}
                    className={`num sortable ${sort === c.key ? 'active' : ''}`}
                    onClick={() => setSort(c.key)}
                  >
                    {c.label}{sort === c.key ? ' ↓' : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.rows.length === 0 && (
                <tr><td colSpan={COLS.length + 2} className="muted" style={{ textAlign: 'center' }}>
                  No creators with data yet.
                </td></tr>
              )}
              {q.data.rows.map((c, idx) => (
                <tr key={c.creatorCode}>
                  <td className="muted">{offset + idx + 1}</td>
                  <td>
                    <Link to={`/creator/${encodeURIComponent(c.creatorCode)}`}>{c.creatorCode}</Link>
                  </td>
                  {COLS.map((col) => (
                    <td key={col.key} className="num" title={fmtNum(col.pick(c))}>
                      {fmtCompact(col.pick(c))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pagination">
        <button disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
          ← Prev
        </button>
        <span className="muted">
          {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {fmtNum(total)}
        </span>
        <button disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>
          Next →
        </button>
      </div>
    </div>
  );
}
