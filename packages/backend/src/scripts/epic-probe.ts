import { epic } from '../epic/client.js';

async function main() {
  console.log('listIslands...');
  const list = await epic.listIslands({ size: 3 });
  console.log(`  got ${list.data.length} islands, nextCursor=${list.meta.page.nextCursor}`);
  for (const i of list.data) {
    console.log(`  - ${i.code} "${i.title}" by ${i.creatorCode} [${i.tags.join(', ')}]`);
  }

  const code = '3225-0366-8885';
  console.log(`getIsland(${code})...`);
  const det = await epic.getIsland(code);
  console.log(`  ${det.title} createdIn=${det.createdIn}`);

  console.log('getSingleMetric peak-ccu minute last 60min...');
  const now = new Date();
  const from = new Date(now.getTime() - 60 * 60 * 1000);
  const m = await epic.getSingleMetric(code, 'minute', 'peak-ccu', from, now);
  const last = m.intervals[m.intervals.length - 1];
  console.log(`  ${m.intervals.length} buckets; latest=${last?.value ?? 'null'} @ ${last?.timestamp}`);

  console.log('getCombinedMetrics day 7d...');
  const fromDay = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const c = await epic.getCombinedMetrics(code, 'day', fromDay, now);
  console.log(`  peakCCU buckets=${c.peakCCU?.length ?? 0}, retention buckets=${c.retention?.length ?? 0}`);
  console.log('  peak last day =', c.peakCCU?.[c.peakCCU.length - 1]);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
