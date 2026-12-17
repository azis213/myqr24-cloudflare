import { useEffect, useState, useSyncExternalStore } from "react";
import {
  captureSnapshot,
  loadCaptures,
  subscribeCaptures,
  type ScanCapture,
} from "./captureStore";

/** Alle Nicht-TAG-Scans dieses Geräts (Link/Text/WLAN). */
export function useCaptures(): { status: "loading" | "ready"; captures: ScanCapture[] } {
  const captures = useSyncExternalStore(subscribeCaptures, captureSnapshot, captureSnapshot);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void loadCaptures().finally(() => {
      if (active) setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return { status: loaded ? "ready" : "loading", captures };
}

