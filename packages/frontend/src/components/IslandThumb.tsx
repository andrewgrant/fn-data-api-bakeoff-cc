// Deterministic placeholder thumbnail seeded from the island code. The
// official Fortnite Data API does not expose thumbnail URLs, so this is what
// we display until a future enhancement adds image scraping.

function hash(code: string): number {
  let h = 5381;
  for (let i = 0; i < code.length; i++) h = ((h << 5) + h + code.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const PALETTE = [
  ['#7c3aed', '#06b6d4'],
  ['#ef4444', '#f59e0b'],
  ['#22c55e', '#06b6d4'],
  ['#ec4899', '#7c3aed'],
  ['#f59e0b', '#ef4444'],
  ['#06b6d4', '#22c55e'],
  ['#a855f7', '#ec4899'],
  ['#3b82f6', '#06b6d4'],
];

export function IslandThumb({ code, title, size = 80 }: { code: string; title: string; size?: number }) {
  const h = hash(code);
  const [from, to] = PALETTE[h % PALETTE.length];
  const initials = title
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';
  return (
    <div
      className="island-thumb"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${from}, ${to})`,
        fontSize: size / 2.5,
      }}
      aria-label={`Thumbnail for ${title}`}
    >
      {initials}
    </div>
  );
}
