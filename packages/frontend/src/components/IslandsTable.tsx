import { Link } from 'react-router-dom';
import type { Island, IslandSort, SortDir } from '@fn/shared';
import { fmtCompact, fmtNum } from '../lib/format.js';
import { IslandThumb } from './IslandThumb.js';

interface Col {
  key: IslandSort;
  label: string;
  pick: (i: Island) => number | null;
}

const COLS: Col[] = [
  { key: 'players_now', label: 'Players Now', pick: (i) => i.currentCcu },
  { key: 'peak_24h', label: '24h Peak', pick: (i) => i.peakCcu24h },
  { key: 'peak_alltime', label: 'All-Time Peak', pick: (i) => i.peakCcuAlltime },
  { key: 'plays_24h', label: '24h Plays', pick: (i) => i.plays24h },
  { key: 'players_24h', label: '24h Players', pick: (i) => i.uniquePlayers24h },
  { key: 'minutes_24h', label: '24h Minutes', pick: (i) => i.minutes24h },
  { key: 'favorites_24h', label: '24h Favs', pick: (i) => i.favorites24h },
];

interface Props {
  rows: Island[];
  sort: IslandSort;
  dir: SortDir;
  onSort?: (sort: IslandSort) => void;
  showRank?: boolean;
}

export function IslandsTable({ rows, sort, dir, onSort, showRank = true }: Props) {
  return (
    <div className="table-wrap">
      <table className="data-table islands-table">
        <thead>
          <tr>
            {showRank && <th>#</th>}
            <th>Island</th>
            {COLS.map((c) => (
              <th
                key={c.key}
                className={`num sortable ${sort === c.key ? 'active' : ''}`}
                onClick={() => onSort?.(c.key)}
                title={`Sort by ${c.label}`}
              >
                {c.label}
                {sort === c.key ? (dir === 'desc' ? ' ↓' : ' ↑') : ''}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={COLS.length + (showRank ? 2 : 1)} className="muted" style={{ textAlign: 'center' }}>
                No islands match yet. The data layer might still be warming up.
              </td>
            </tr>
          )}
          {rows.map((r, idx) => (
            <tr key={r.code}>
              {showRank && <td className="muted">{idx + 1}</td>}
              <td className="island-cell">
                <Link to={`/island/${encodeURIComponent(r.code)}`} className="island-link">
                  <IslandThumb code={r.code} title={r.title} size={36} />
                  <div className="island-meta">
                    <div className="island-title">{r.title || '(untitled)'}</div>
                    <div className="island-sub">
                      <code>{r.code}</code>
                      {r.creatorCode && (
                        <>
                          {' · by '}
                          <Link
                            to={`/creator/${encodeURIComponent(r.creatorCode)}`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {r.creatorCode}
                          </Link>
                        </>
                      )}
                      {r.createdIn && <span className="muted"> · {r.createdIn}</span>}
                    </div>
                  </div>
                </Link>
              </td>
              {COLS.map((c) => (
                <td key={c.key} className="num" title={fmtNum(c.pick(r))}>
                  {fmtCompact(c.pick(r))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
