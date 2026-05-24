import { epic } from '../epic/client.js';
import { islandFromListItem, upsertIslandsBatch, getCursor, setCursor } from './repo.js';
import type { MiniLogger } from '../lib/log.js';

const PAGE_SIZE = 1000;
// Stop the incremental crawler after this many consecutive pages contain
// only known codes — see PLAN §6.1.
const EMPTY_PAGE_THRESHOLD = 3;
// Hard ceiling on pages walked in a single run. The actual Epic catalog is
// large (~500k+ rows); we cap to avoid runaway runs but the cap is generous
// enough that a cold start covers everything in one go.
const MAX_PAGES = 2000;

interface CrawlResult {
  pagesWalked: number;
  islandsSeen: number;
  inserted: number;
  updated: number;
  stoppedReason: 'empty-threshold' | 'no-cursor' | 'max-pages' | 'full-done';
  lastCursor: string | null;
}

async function crawl(
  log: MiniLogger,
  opts: { startCursor: string | null; mode: 'incremental' | 'full' },
): Promise<CrawlResult> {
  let cursor: string | null = opts.startCursor;
  let pagesWalked = 0;
  let islandsSeen = 0;
  let inserted = 0;
  let updated = 0;
  let consecutiveEmpty = 0;
  let stopped: CrawlResult['stoppedReason'] = 'full-done';

  while (pagesWalked < MAX_PAGES) {
    const resp = await epic.listIslands({ size: PAGE_SIZE, after: cursor });
    pagesWalked++;
    islandsSeen += resp.data.length;

    const rows = resp.data.map(islandFromListItem);
    const result = upsertIslandsBatch(rows);
    inserted += result.inserted;
    updated += result.updated;

    log.info(
      { page: pagesWalked, count: resp.data.length, inserted: result.inserted, updated: result.updated, cursor },
      'catalog page',
    );

    if (opts.mode === 'incremental') {
      if (result.inserted === 0) consecutiveEmpty++;
      else consecutiveEmpty = 0;
      if (consecutiveEmpty >= EMPTY_PAGE_THRESHOLD) {
        stopped = 'empty-threshold';
        break;
      }
    }

    cursor = resp.meta.page.nextCursor ?? null;
    if (!cursor) {
      stopped = opts.mode === 'incremental' ? 'no-cursor' : 'full-done';
      break;
    }
  }

  if (pagesWalked >= MAX_PAGES) stopped = 'max-pages';
  return { pagesWalked, islandsSeen, inserted, updated, stoppedReason: stopped, lastCursor: cursor };
}

export async function runCatalogIncremental(log: MiniLogger): Promise<{ note?: string }> {
  // Incremental always starts from the newest end of the list (no cursor).
  // The early-exit on consecutive empty pages keeps it cheap on steady state.
  const r = await crawl(log, { startCursor: null, mode: 'incremental' });
  return {
    note: `pages=${r.pagesWalked} seen=${r.islandsSeen} inserted=${r.inserted} updated=${r.updated} stop=${r.stoppedReason}`,
  };
}

export async function runCatalogFull(log: MiniLogger): Promise<{ note?: string }> {
  // The full crawl resumes from its persisted cursor so a long run can
  // survive a restart without re-walking pages it's already done.
  const start = getCursor('catalog-crawl-full');
  log.info({ start }, 'full crawl starting');
  const r = await crawl(log, { startCursor: start, mode: 'full' });
  // Persist progress: if we finished, clear the cursor; otherwise stash it
  // so the next run picks up where we left off.
  setCursor('catalog-crawl-full', r.lastCursor && r.stoppedReason === 'max-pages' ? r.lastCursor : null);
  return {
    note: `pages=${r.pagesWalked} seen=${r.islandsSeen} inserted=${r.inserted} updated=${r.updated} stop=${r.stoppedReason}`,
  };
}
