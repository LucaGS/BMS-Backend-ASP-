import { useEffect, useRef, useState } from 'react';

export interface BarDatum {
  label: string;
  value: number;
  /** Optionaler Anteil, der dunkel hervorgehoben wird (z. B. Fehler). */
  highlight?: number;
}

interface Props {
  data: BarDatum[];
  title: string;
  valueLabel: string;
  highlightLabel?: string;
  height?: number;
  formatLabel?: (label: string) => string;
}

/**
 * Schlanke Balkengrafik ohne Bibliothek: eine Reihe, eine Achse, Tooltip beim Zeigen
 * und eine Tabellenansicht für Screenreader und zum Nachlesen.
 */
export function BarChart({ data, title, valueLabel, highlightLabel, height = 160, formatLabel = (l) => l }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);

  // Echte Breite messen, damit Schrift und Balken nicht mitskaliert werden.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const max = Math.max(1, ...data.map((d) => d.value));
  const niceMax = niceCeil(max);
  const left = 32;
  const bottom = 20;
  const plotH = height - bottom - 8;
  const slot = (width - left) / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(28, slot - 2));
  const ticks = [0, niceMax / 2, niceMax];
  const labelEvery = Math.ceil(data.length / 8);
  const active = hover != null ? data[hover] : null;

  return (
    <figure className="chart">
      <figcaption className="sr-only">{title}</figcaption>
      <div className="chart-wrap" ref={wrapRef}>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} width={width} height={height} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => {
            const y = 8 + plotH - (t / niceMax) * plotH;
            return (
              <g key={t}>
                <line x1={left} x2={width} y1={y} y2={y} className="chart-grid" />
                <text x={left - 6} y={y + 3} className="chart-axis" textAnchor="end">
                  {formatTick(t)}
                </text>
              </g>
            );
          })}
          {data.map((d, i) => {
            const x = left + i * slot + (slot - barW) / 2;
            const h = (d.value / niceMax) * plotH;
            const hh = ((d.highlight ?? 0) / niceMax) * plotH;
            const y = 8 + plotH - h;
            return (
              <g key={d.label} onMouseEnter={() => setHover(i)}>
                <rect x={left + i * slot} y={8} width={slot} height={plotH} fill="transparent" />
                {h > 0 && <path d={roundedTop(x, y, barW, h, Math.min(4, barW / 2))} className={`chart-bar ${hover === i ? 'is-hover' : ''}`} />}
                {hh > 0 && <rect x={x} y={8 + plotH - hh} width={barW} height={hh} className="chart-bar-highlight" />}
                {i % labelEvery === 0 && (
                  <text x={x + barW / 2} y={height - 4} className="chart-axis" textAnchor="middle">
                    {formatLabel(d.label)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {active && hover != null && (
          <div className="chart-tooltip" style={{ left: `${((left + hover * slot + slot / 2) / width) * 100}%` }}>
            <strong>{formatLabel(active.label)}</strong>
            <span>
              {valueLabel}: {active.value}
            </span>
            {highlightLabel && <span>{highlightLabel}: {active.highlight ?? 0}</span>}
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>Als Tabelle anzeigen</summary>
        <table className="table compact">
          <thead>
            <tr>
              <th>Zeitpunkt</th>
              <th className="num">{valueLabel}</th>
              {highlightLabel && <th className="num">{highlightLabel}</th>}
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label}>
                <td>{formatLabel(d.label)}</td>
                <td className="num">{d.value}</td>
                {highlightLabel && <td className="num">{d.highlight ?? 0}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function niceCeil(value: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const n = value / magnitude;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return Math.max(2, step * magnitude);
}

function formatTick(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Balken mit runden Ecken oben, gerade an der Grundlinie. */
function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

export const shortDay = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
export const shortMonth = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
