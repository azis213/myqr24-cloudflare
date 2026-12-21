import { useEffect, useSyncExternalStore } from "react";
import { noteShellMount } from "./monitor";
import {
  performanceSnapshot,
  startPerformanceMonitor,
  stopPerformanceMonitor,
  subscribePerformance,
} from "./monitor";

/** Startet den Diagnose-Monitor für die Lebensdauer der Komponente. */
export function usePerformanceMonitor() {
  useEffect(() => {
    startPerformanceMonitor();
    noteShellMount();
    return () => stopPerformanceMonitor();
  }, []);

  return useSyncExternalStore(subscribePerformance, performanceSnapshot, performanceSnapshot);
}
