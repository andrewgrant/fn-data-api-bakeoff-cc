import { useSearchParams } from 'react-router-dom';
import { useState, useDeferredValue, useMemo } from 'react';
import { useIslands, useTrending, useModes, useTags } from '../api/client.js';
import { IslandsTable } from '../components/IslandsTable.js';
import { IslandThumb } from '../components/IslandThumb.js';
import { Link } from 'react-router-dom';
import type { IslandSort, SortDir } from '@fn/shared';
import { fmtCompact, fmtNum } from '../lib/format.js';

const PAGE_SIZE = 50;

export function IslandsList() {
  const [params, setParams] = useSearchParams();
  const sort = (params.get('sort') as IslandSort) || 'players_now';
  const dir: SortDir = (params.get('dir') as SortDir) || 'desc';
  const mode = params.get('mode') || '';
  const createdIn = params.get('created_in') || '';
  const tags = params.get('tags') || '';
  const q = params.get('q') || '';
  const offset = Number(params.get('offset') ?? '0') || 0;

  const [searchInput, setSearchInput] = useState(q);
  const deferredQ = useDeferredValue(searchInput);

  const updateParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v === null || v === '') next.delete(k);
    else next.set(k, v);
    if (k !== 'offset') next.delete('offset');
    setParams(next);
  };

  const onSort = (s: IslandSort) => {
    const next = new URLSearchParams(params);
    if (s === sort) next.set('dir', dir === 'desc' ? 'asc' : 'desc');
    else {
      next.set('sort', s);
      next.set('dir', 'desc');
    }
    next.delete('offset');
    setParams(next);
  };

  const islandsQuery = useIslands({
    sort,
    dir,
    mode: mode || undefined,
    createdIn: createdIn || undefined,
    tags: tags || undefined,
    q: deferredQ || undefined,
    limit: PAGE_SIZE,
    offset,
  });

  const trending = useTrending(5);
  const modes = useModes();
  const tagsQuery = useTags();

  const selectedTags = useMemo(() => new Set(tags.split(',').filter(Boolean)), [tags]);

  const toggleTag = (t: string) => {
    const next = new Set(selectedTags);
    if (next.has(t)) next.delete(t);
    else next.add(t);
    updateParam('tags', next.size > 0 ? [...next].join(',') : null);
  };

  const total = islandsQuery.data?.total ?? 0;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="islands-page">
      {trending.data && trending.data.rows.length > 0 && (
        <section className="trending">
          <h2 className="trending-header">Trending now</h2>
          <div className="trending-row">
            {trending.data.rows.map((i) => (
              <Link key={i.code} to={`/island/${encodeURIComponent(i.code)}`} className="trending-card">
                <IslandThumb code={i.code} title={i.title} size={56} />
                <div className="trending-meta">
                  <div className="trending-title">{i.title}</div>
                  <div className="trending-sub">
                    <span className="muted">24h peak </span>
                    <strong>{fmtCompact(i.peakCcu24h)}</strong>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="directory-grid">
        <aside className="filters">
          <div className="filter-group">
            <label htmlFor="q">Search</label>
            <input
              id="q"
              type="search"
              placeholder="Title contains…"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                updateParam('q', e.target.value || null);
              }}
            />
          </div>
          <div className="filter-group">
            <label>Built in</label>
            <div className="seg">
              <button
                className={createdIn === '' ? 'active' : ''}
                onClick={() => updateParam('created_in', null)}
              >
                All
              </button>
              {(modes.data?.rows ?? []).slice(0, 4).map((m) => (
                <button
                  key={m.mode}
                  className={createdIn === m.mode ? 'active' : ''}
                  onClick={() => updateParam('created_in', m.mode)}
                >
                  {m.mode} <span className="muted">({fmtCompact(m.count)})</span>
                </button>
              ))}
            </div>
          </div>
          <div className="filter-group">
            <label>Tags ({selectedTags.size} selected)</label>
            <div className="tag-cloud">
              {(tagsQuery.data?.rows ?? []).slice(0, 60).map((t) => (
                <button
                  key={t.tag}
                  className={`pill tag ${selectedTags.has(t.tag) ? 'on' : ''}`}
                  onClick={() => toggleTag(t.tag)}
                >
                  {t.tag} <span className="muted">{fmtCompact(t.count)}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <section className="results">
          <div className="results-header">
            <div>
              <h1>Islands</h1>
              <p className="muted">
                {fmtNum(total)} islands match · page {page} of {totalPages}
              </p>
            </div>
          </div>
          {islandsQuery.isLoading && <div className="loading">Loading islands…</div>}
          {islandsQuery.error && <div className="error">Failed to load.</div>}
          {islandsQuery.data && (
            <IslandsTable rows={islandsQuery.data.rows} sort={sort} dir={dir} onSort={onSort} />
          )}
          <div className="pagination">
            <button disabled={offset === 0} onClick={() => updateParam('offset', String(Math.max(0, offset - PAGE_SIZE)))}>
              ← Prev
            </button>
            <span className="muted">
              {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {fmtNum(total)}
            </span>
            <button
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => updateParam('offset', String(offset + PAGE_SIZE))}
            >
              Next →
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
