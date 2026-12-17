import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../../api/client";
import { COLLECTION_ENTRY_MAX_LENGTH } from "../../api/collectionScans";
import { addCollectionEntry } from "../../features/scans/collectionStore";
import { useCollectionScans } from "../../features/scans/useCollectionScans";
import { AddScanView } from "./AddScanView";

/**
 * „Scan hinzufügen" (`/accounts/collections/scans/new`, Spezifikation 1.8, §3.8).
 *
 * Keine inhaltliche Prüfung: Der Server nimmt jede Eingabe bis 255 Zeichen.
 * Der Hook lädt die Sammlung, damit `used`/`limit` bekannt sind und der neue
 * Eintrag sofort im Store liegt (die Liste zeigt ihn nach der Rückkehr).
 */
export function AddScanPage() {
  const navigate = useNavigate();
  const collection = useCollectionScans();
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();

  const trimmed = value.trim();
  const tooLong = trimmed.length > COLLECTION_ENTRY_MAX_LENGTH;
  const limitReached = collection.used >= collection.limit;

  const submit = async () => {
    if (submitting || trimmed.length === 0 || tooLong || limitReached) return;
    setSubmitting(true);
    setError(undefined);
    try {
      const saved = await addCollectionEntry({ url: trimmed });
      navigate(`/accounts/collections/scans?added=${encodeURIComponent(saved.id)}`, { replace: true });
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Der Eintrag konnte nicht gespeichert werden.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AddScanView
      error={error}
      limitReached={limitReached}
      maxLength={COLLECTION_ENTRY_MAX_LENGTH}
      onCancel={() => navigate("/accounts/collections/scans")}
      onChange={setValue}
      onSubmit={() => void submit()}
      submitting={submitting}
      tooLong={tooLong}
      value={value}
    />
  );
}
