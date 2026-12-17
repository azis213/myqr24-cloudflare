/**
 * Kamerazugriff des Scanners (Spezifikation 1.9, §3.9).
 *
 * `getUserMedia` wird **erst** aufgerufen, wenn der Nutzer „Kamera starten"
 * antippt. Der Stream wird nach einem Treffer und beim Verlassen der Seite
 * zuverlässig gestoppt; es wird nichts aufgezeichnet oder hochgeladen.
 */
export type CameraFacing = "environment" | "user";

export type CameraErrorCode = "unsupported" | "denied" | "missing" | "busy" | "failed";

export interface CameraError {
  code: CameraErrorCode;
  message: string;
}

export function cameraErrorMessage(error: unknown): CameraError {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return {
      code: "denied",
      message: "Der Kamera-Zugriff wurde verweigert. Erlaube ihn in den Browser-Einstellungen oder nimm ein Foto auf.",
    };
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return {
      code: "missing",
      message: "Es wurde keine Kamera gefunden. Du kannst stattdessen ein Foto des Codes aufnehmen.",
    };
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return {
      code: "busy",
      message: "Die Kamera wird gerade von einer anderen App verwendet. Schließe sie und versuche es erneut.",
    };
  }
  return {
    code: "failed",
    message: "Die Kamera konnte nicht gestartet werden. Nimm stattdessen ein Foto des Codes auf.",
  };
}

export function cameraSupported(): boolean {
  return typeof navigator !== "undefined"
    && typeof navigator.mediaDevices === "object"
    && typeof navigator.mediaDevices?.getUserMedia === "function";
}

export async function openCamera(facing: CameraFacing = "environment"): Promise<MediaStream> {
  if (!cameraSupported()) {
    throw Object.assign(new Error("Kamera nicht verfügbar"), { name: "NotSupportedError" });
  }
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  });
}

export function stopCamera(stream: MediaStream | null): void {
  for (const track of stream?.getTracks() ?? []) {
    try {
      track.stop();
    } catch {
      /* nichts zu tun */
    }
  }
}
