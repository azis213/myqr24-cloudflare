import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../../api/client";
import { addCollectionEntry } from "../../features/scans/collectionStore";
import {
  cameraErrorMessage,
  openCamera,
  stopCamera,
  type CameraError,
  type CameraFacing,
} from "../../features/scanner/camera";
import { attachLocation, persistScan, type ScanRef } from "../../features/scanner/captureScan";
import {
  createScanDecoder,
  decodeImageFile,
  type DecoderName,
  type ScanDecoder,
} from "../../features/scanner/decoder";
import { clearPendingScan, readPendingScan, writePendingScan } from "../../features/scanner/pendingScan";
import { collectionText, classifyScan, type ClassifiedScan } from "../../features/scanner/scanPayload";
import { requestLocation, setScannerPref } from "../../features/scanner/prefs";
import type { ScanAction } from "../../features/scanner/resultActions";
import { useScannerPrefs } from "../../features/scanner/useScannerPrefs";
import { useSession } from "../../session/useSession";
import { ScannerView, type ScannerNotice, type ScannerState } from "./ScannerView";

/**
 * Kamera-Scanner (`/scanner`, Spezifikation 1.9, §3.9).
 *
 * Die Seite wird als eigener Chunk geladen. Jeder Scan landet **vor** jeder
 * Aktion im Geräte-Cache; die Konto-Sammlung ist ein zusätzlicher, expliziter
 * Schritt („TAG speichern") oder der Opt-in „automatisch übernehmen".
 */
export function ScannerPage() {
  const navigate = useNavigate();
  const { status } = useSession();
  const prefs = useScannerPrefs();
  const [state, setState] = useState<ScannerState>({ kind: "idle" });
  const [facing, setFacing] = useState<CameraFacing>("environment");
  const [decoderName, setDecoderName] = useState<DecoderName>();
  const [notice, setNotice] = useState<ScannerNotice>();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const decoderRef = useRef<ScanDecoder | null>(null);
  const prefsRef = useRef(prefs);
  const statusRef = useRef(status);
  prefsRef.current = prefs;
  statusRef.current = status;

  const stopStream = useCallback(() => {
    if (timerRef.current !== undefined) {
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    stopCamera(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const messageFor = (error: unknown): string => {
    if (error instanceof ApiError) return error.message;
    return "Der Eintrag konnte nicht in deiner Sammlung gespeichert werden.";
  };

  const markSaved = () => {
    setState((previous) => (previous.kind === "result" ? { ...previous, savedInCollection: true } : previous));
  };

  const saveToCollection = useCallback(async (scan: ClassifiedScan) => {
    const text = collectionText(scan);
    if (!text) {
      setNotice({ tone: "error", message: "Der Inhalt ist zu lang für die Sammlung (max. 255 Zeichen)." });
      return;
    }
    if (statusRef.current !== "authenticated") {
      if (!writePendingScan(text)) {
        setNotice({ tone: "error", message: "Der Scan konnte für die Anmeldung nicht zwischengespeichert werden." });
        return;
      }
      navigate(`/auth/start?returnTo=${encodeURIComponent("/scanner")}`);
      return;
    }
    try {
      await addCollectionEntry({ url: text });
      markSaved();
      setNotice({ tone: "success", message: "In deiner Sammlung gespeichert." });
    } catch (error) {
      setNotice({ tone: "error", message: messageFor(error) });
    }
  }, [navigate]);

  const handleText = useCallback(async (text: string) => {
    stopStream();
    const scan = classifyScan(text);
    if (!scan) {
      setState({ kind: "idle" });
      setNotice({ tone: "error", message: "Der Code enthält keinen lesbaren Inhalt." });
      return;
    }

    let ref: ScanRef | undefined;
    try {
      ref = await persistScan(scan);
    } catch {
      // Der Cache ist Komfort; Öffnen bleibt möglich.
    }
    setState({ kind: "result", scan, savedInCollection: false });
    setNotice(undefined);

    if (prefsRef.current.rememberLocation && ref) {
      void requestLocation().then((location) => {
        if (location) void attachLocation(ref, location);
      });
    }

    const autoAdd = prefsRef.current.autoAddToAccount
      && statusRef.current === "authenticated"
      && (scan.kind === "tag" || scan.kind === "link");
    if (autoAdd) {
      const value = collectionText(scan);
      if (value) {
        try {
          await addCollectionEntry({ url: value });
          markSaved();
          setNotice({ tone: "success", message: "Automatisch in deiner Sammlung gespeichert." });
        } catch (error) {
          setNotice({ tone: "error", message: messageFor(error) });
        }
      }
    }
  }, [stopStream]);

  const startCamera = useCallback(async (nextFacing: CameraFacing = facing) => {
    stopStream();
    setNotice(undefined);
    setState({ kind: "starting" });
    setFacing(nextFacing);
    try {
      const stream = await openCamera(nextFacing);
      streamRef.current = stream;
      setState({ kind: "scanning" });
    } catch (error) {
      const cameraError: CameraError = cameraErrorMessage(error);
      setState({ kind: "error", error: cameraError });
    }
  }, [facing, stopStream]);

  // Decode-Schleife: startet erst, wenn das Video im DOM ist.
  useEffect(() => {
    if (state.kind !== "scanning") return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    void video.play().catch(() => undefined);

    let cancelled = false;
    const loop = async () => {
      if (cancelled) return;
      try {
        if (!decoderRef.current) {
          decoderRef.current = await createScanDecoder();
          setDecoderName(decoderRef.current.name);
        }
        if (cancelled) return;
        const found = await decoderRef.current.decode(video);
        if (found) {
          await handleText(found);
          return;
        }
      } catch {
        /* nächster Versuch */
      }
      if (!cancelled) timerRef.current = window.setTimeout(loop, 250);
    };
    timerRef.current = window.setTimeout(loop, 400);

    return () => {
      cancelled = true;
      if (timerRef.current !== undefined) {
        window.clearTimeout(timerRef.current);
        timerRef.current = undefined;
      }
    };
  }, [state.kind, handleText]);

  // Aufräumen beim Verlassen der Seite.
  useEffect(() => () => stopStream(), [stopStream]);

  // Nach einem Login: den zwischengespeicherten Scan einmalig übernehmen.
  useEffect(() => {
    if (status !== "authenticated") return;
    const pending = readPendingScan();
    if (!pending) return;
    clearPendingScan();
    void addCollectionEntry({ url: pending })
      .then(() => setNotice({ tone: "success", message: "Der gescannte TAG wurde in deiner Sammlung gespeichert." }))
      .catch((error) => setNotice({ tone: "error", message: messageFor(error) }));
  }, [status]);

  const pickFile = async (file: File) => {
    setNotice(undefined);
    setState({ kind: "starting" });
    const text = await decodeImageFile(file);
    if (text) {
      await handleText(text);
      return;
    }
    setState({ kind: "idle" });
    setNotice({ tone: "error", message: "Auf dem Foto wurde kein QR-Code erkannt." });
  };

  const onAction = (action: ScanAction) => {
    if (state.kind !== "result") return;
    const scan = state.scan;
    if (action.id === "open-tag") {
      window.location.assign(scan.scanUrl ?? scan.raw);
      return;
    }
    if (action.id === "claim-tag") {
      if (scan.tagId) navigate(`/accounts/tags/new?claim=${encodeURIComponent(scan.tagId)}`);
      return;
    }
    if (action.id === "open-link") {
      if (scan.url) window.open(scan.url, "_blank", "noopener,noreferrer");
      return;
    }
    if (action.id === "save-collection") {
      void saveToCollection(scan);
    }
  };

  return (
    <ScannerView
      decoderName={decoderName}
      facing={facing}
      notice={notice}
      onAction={onAction}
      onCopy={(value) => {
        if (!value) return;
        void navigator.clipboard?.writeText(value)
          .then(() => setNotice({ tone: "success", message: "In die Zwischenablage kopiert." }))
          .catch(() => setNotice({ tone: "error", message: "Kopieren ist in diesem Browser nicht erlaubt." }));
      }}
      onLogin={() => navigate(`/auth/start?returnTo=${encodeURIComponent("/scanner")}`)}
      onPickFile={(file) => void pickFile(file)}
      onRescan={() => {
        setNotice(undefined);
        setState({ kind: "idle" });
      }}
      onStart={() => void startCamera()}
      onStop={() => {
        stopStream();
        setState({ kind: "idle" });
      }}
      onSwitchCamera={() => void startCamera(facing === "environment" ? "user" : "environment")}
      onTogglePref={(key, value) => {
        setScannerPref(key, value);
        setNotice(undefined);
      }}
      prefs={prefs}
      state={state}
      status={status}
      videoRef={videoRef}
    />
  );
}
