import { bootAgeSeconds, formatMegabytes, shellMountCount } from "./monitor";
import { usePerformanceMonitor } from "./usePerformanceMonitor";

/**
 * Kompakte Diagnosezeile im Verwaltungs-Footer.
 *
 * Bewusst eine eigene Komponente: Das Sampling aktualisiert alle zwei Sekunden
 * nur diese Zeile, nicht die gesamte Shell.
 *
 * TODO(production): Zusammen mit Build-Stempel und `src/performance/*` vor
 * dem Production-Release entfernen (O-7 im Umsetzungsplan).
 */
export function PerformanceBadge() {
  const perf = usePerformanceMonitor();
  const heap = perf.heap;
  const delta = perf.deltaBytes;
  const deltaLabel = delta === null ? "" : ` (${delta >= 0 ? "+" : "-"}${formatMegabytes(Math.abs(delta))})`;
  const heapLabel = heap
    ? `Heap ${formatMegabytes(heap.usedBytes)}/${formatMegabytes(heap.limitBytes)} MB${deltaLabel}`
    : "Heap n/a";
  const longTasks = perf.supported.longTasks
    ? `Long Tasks ${perf.longTasks} · letzter ${perf.lastLongTaskMs === null ? "–" : `${Math.round(perf.lastLongTaskMs)} ms`}`
    : "Long Tasks n/a";
  const boot = `Boot ${bootAgeSeconds()}s · Shell #${shellMountCount()}`;

  return (
    <span className="admin-perf">
      {boot} · {heapLabel} · {longTasks}
    </span>
  );
}
