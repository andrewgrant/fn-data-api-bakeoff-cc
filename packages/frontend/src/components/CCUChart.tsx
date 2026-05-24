import { useMemo, useRef, useEffect } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { HistoryPoint } from '@fn/shared';

interface Props {
  points: HistoryPoint[];
  label?: string;
  height?: number;
  yFormatter?: (n: number) => string;
}

// We use uPlot directly (not the wrapper) because the React wrappers stutter
// on rapid window switches. uPlot is forgiving as long as you re-init on
// data-shape changes.
export function CCUChart({ points, label = 'Players', height = 280, yFormatter }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  const data = useMemo<[number[], (number | null)[]]>(() => {
    const ts: number[] = [];
    const vs: (number | null)[] = [];
    for (const p of points) {
      ts.push(p.ts);
      vs.push(p.value);
    }
    return [ts, vs];
  }, [points]);

  useEffect(() => {
    if (!ref.current) return;
    const opts: uPlot.Options = {
      width: ref.current.clientWidth,
      height,
      cursor: { drag: { x: true, y: false } },
      scales: { x: { time: true }, y: { auto: true } },
      axes: [
        {
          stroke: '#8a93a6',
          grid: { stroke: '#232a3b', width: 1 },
          ticks: { stroke: '#232a3b' },
        },
        {
          stroke: '#8a93a6',
          grid: { stroke: '#232a3b', width: 1 },
          ticks: { stroke: '#232a3b' },
          values: yFormatter ? (_u, splits) => splits.map((s) => yFormatter(s)) : undefined,
        },
      ],
      series: [
        {},
        {
          label,
          stroke: '#06b6d4',
          width: 2,
          fill: 'rgba(6, 182, 212, 0.12)',
          spanGaps: true,
          points: { show: false },
        },
      ],
      padding: [12, 12, 0, 0],
    };
    plotRef.current?.destroy();
    plotRef.current = new uPlot(opts, data, ref.current);
    const ro = new ResizeObserver(() => {
      if (plotRef.current && ref.current) {
        plotRef.current.setSize({ width: ref.current.clientWidth, height });
      }
    });
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      plotRef.current?.destroy();
      plotRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, height, label]);

  if (points.length === 0) {
    return <div className="chart-empty">No data for this window yet.</div>;
  }

  return <div ref={ref} className="ccu-chart" style={{ width: '100%', height }} />;
}
