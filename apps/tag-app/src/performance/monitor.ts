/**
 * Diagnose des Laufzeitverhaltens (Heap, lange Main-Thread-Tasks, Boot/Shell).
 *
 * Eine installierte PWA läuft lange und zeigt auf Geräten andere Pause-Muster
 * als ein Browser-Tab. Der Monitor macht sichtbar, ob der Heap wächst, ob lange
 * Tasks die Verzögerung erklären oder ob die Seite/die Shell neu startet.
 * Er ist **temporär** und wird nach der Ursachenfindung wieder entfernt.
 */

export interface HeapSample {
  usedBytes: number;
  totalBytes: number;
  limitBytes: number;
}

export interface PerformanceSnapshot {
  heap: HeapSample | null;
  baselineUsedBytes: number | null;
  deltaBytes: number | null;
  longTasks: number;
  lastLongTaskMs: number | null;
  supported: { heap: boolean; longTasks: boolean };
}

const INITIAL: PerformanceSnapshot = {
  heap: null,
  baselineUsedBytes: null,
  deltaBytes: null,
  longTasks: 0,
  lastLongTaskMs: null,
  supported: { heap: false, longTasks: false },
};

/**
 * Zeitpunkt des Modulladens. Ein vollständiger Seiten-Reload lädt das Modul neu
 * und setzt diesen Wert zurück; ein reiner React-Remount nicht.
 */
export const BOOT_TIME = Date.now();

let shellMounts = 0;

/** Zählt die Mounts der Verwaltungs-Shell (nicht der Seite). */
export function noteShellMount(): void {
  shellMounts += 1;
}

export function shellMountCount(): number {
  return shellMounts;
}

/** Alter der Seite in Sekunden (0 direkt nach dem Laden). */
export function bootAgeSeconds(now = Date.now()): number {
  return Math.max(0, Math.round((now - BOOT_TIME) / 1000));
}

type MemoryPerformance = Performance & {
  memory?: {
    usedJSHeapSize: number;
    totalJSHeapSize: number;
    jsHeapSizeLimit: number;
  };
};

let current = INITIAL;
const listeners = new Set<() => void>();
let refs = 0;
let intervalId: ReturnType<typeof setInterval> | undefined;
let observer: PerformanceObserver | null = null;

function emit(): void {
  for (const listener of listeners) listener();
}

function update(patch: Partial<PerformanceSnapshot>): void {
  current = { ...current, ...patch };
  emit();
}

/** Bytes als MB mit deutschem Komma; große Werte ohne Nachkommastelle. */
export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0";
  const mb = bytes / 1_000_000;
  if (mb >= 100) return String(Math.round(mb));
  return Number.isInteger(mb) ? String(mb) : mb.toFixed(1).replace(".", ",");
}

/** Liest `performance.memory` (Chrome); andere Browser liefern `null`. */
export function readHeap(perf?: MemoryPerformance): HeapSample | null {
  const target = perf ?? (typeof performance === "undefined" ? undefined : (performance as MemoryPerformance));
  const memory = target?.memory;
  if (!memory) return null;
  const { usedJSHeapSize, totalJSHeapSize, jsHeapSizeLimit } = memory;
  if (![usedJSHeapSize, totalJSHeapSize, jsHeapSizeLimit].every(Number.isFinite)) return null;
  return { usedBytes: usedJSHeapSize, totalBytes: totalJSHeapSize, limitBytes: jsHeapSizeLimit };
}

function sampleHeap(): void {
  const heap = readHeap();
  const baseline = current.baselineUsedBytes ?? heap?.usedBytes ?? null;
  update({
    heap,
    baselineUsedBytes: baseline,
    deltaBytes: heap && baseline !== null ? heap.usedBytes - baseline : null,
    supported: { ...current.supported, heap: heap !== null },
  });
}

function supportsLongTasks(): boolean {
  if (typeof PerformanceObserver === "undefined") return false;
  const entryTypes = (PerformanceObserver as unknown as { supportedEntryTypes?: readonly string[] })
    .supportedEntryTypes;
  return Array.isArray(entryTypes) && entryTypes.includes("longtask");
}

/** Startet Sampling und Long-Task-Beobachtung (referenzgezählt). */
export function startPerformanceMonitor(): void {
  refs += 1;
  if (refs > 1) return;

  current = INITIAL;
  sampleHeap();

  if (typeof setInterval === "function") {
    intervalId = setInterval(sampleHeap, 2000);
  }

  const longTasks = supportsLongTasks();
  if (longTasks) {
    try {
      observer = new PerformanceObserver((list) => {
        let count = current.longTasks;
        let last = current.lastLongTaskMs;
        for (const entry of list.getEntries()) {
          count += 1;
          last = entry.duration;
        }
        update({ longTasks: count, lastLongTaskMs: last });
      });
      observer.observe({ entryTypes: ["longtask"] });
    } catch {
      observer = null;
    }
  }

  update({ supported: { heap: current.heap !== null, longTasks: observer !== null } });
}

export function stopPerformanceMonitor(): void {
  refs = Math.max(0, refs - 1);
  if (refs > 0) return;
  if (intervalId !== undefined) {
    clearInterval(intervalId);
    intervalId = undefined;
  }
  observer?.disconnect();
  observer = null;
  current = INITIAL;
  emit();
}

/** Stabile Referenz für `useSyncExternalStore`. */
export function performanceSnapshot(): PerformanceSnapshot {
  return current;
}

export function subscribePerformance(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
