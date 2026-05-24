import { Link } from 'react-router-dom';
import { useTags } from '../api/client.js';
import { fmtNum } from '../lib/format.js';

export function TagsList() {
  const q = useTags();
  if (q.isLoading) return <div className="loading">Loading tags…</div>;
  if (q.error) return <div className="error">Failed to load.</div>;
  const rows = q.data?.rows ?? [];
  return (
    <div>
      <h1>Tags</h1>
      <p className="muted">Click a tag to see matching islands.</p>
      <div className="tag-grid">
        {rows.map((t) => (
          <Link key={t.tag} to={`/?tags=${encodeURIComponent(t.tag)}`} className="tag-card">
            <div className="tag-name">{t.tag}</div>
            <div className="tag-count muted">{fmtNum(t.count)}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
