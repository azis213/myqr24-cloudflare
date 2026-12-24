import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { ClaimTagResponse } from "../../../api/tags";
import { ClaimTagForm } from "./ClaimTagForm";
import { NewTagWizard } from "./NewTagWizard";
import "../../../styles/wizard.css";

/**
 * Einstieg „TAG hinzufügen" (Spezifikation § 5.6, Refinement E13).
 *
 * Vier Wege, ein Ziel: der Claim (PIN), die Kennung, der Scan und das Anlegen
 * eines neuen TAGs. Der Claim-Fall ist der erste Weg; die anderen bleiben
 * sichtbar und nutzen denselben Claim-Service oder den bestehenden Assistenten.
 */

type Mode = "menu" | "claim" | "id" | "create";

export interface AddTagPageProps {
  /** Nur für Tests: Claim ohne Netzwerk. */
  claim?: (tagId: string, pin: string) => Promise<ClaimTagResponse>;
}

export function AddTagPage({ claim }: AddTagPageProps) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialClaim = params.get("claim") ?? "";
  const [mode, setMode] = useState<Mode>(initialClaim ? "claim" : "menu");

  if (mode === "claim" || mode === "id") {
    return (
      <ClaimTagForm
        claim={claim}
        initialTagId={mode === "claim" ? initialClaim : undefined}
        onCancel={() => setMode("menu")}
        variant={mode === "claim" ? "claim" : "add"}
      />
    );
  }

  if (mode === "create") {
    return <NewTagWizard />;
  }

  return (
    <section className="admin-page wizard-page">
      <p className="eyebrow">TAG hinzufügen</p>
      <h1>Wie möchtest du das TAG hinzufügen?</h1>
      <div className="wizard-art-grid">
        <button className="wizard-tagType" onClick={() => setMode("claim")} type="button">
          <span aria-hidden="true" className="wizard-tagType-icon">
            🔑
          </span>
          <strong>Claim per PIN</strong>
          <span>Vorproduzierter TAG mit Claim-PIN</span>
        </button>
        <button className="wizard-tagType" onClick={() => setMode("id")} type="button">
          <span aria-hidden="true" className="wizard-tagType-icon">
            ⌨️
          </span>
          <strong>TAG per Kennung</strong>
          <span>Kennung eingeben und übernehmen</span>
        </button>
        <button className="wizard-tagType" onClick={() => navigate("/scanner")} type="button">
          <span aria-hidden="true" className="wizard-tagType-icon">
            📷
          </span>
          <strong>TAG scannen</strong>
          <span>Kamera öffnen und TAG scannen</span>
        </button>
        <button className="wizard-tagType" onClick={() => setMode("create")} type="button">
          <span aria-hidden="true" className="wizard-tagType-icon">
            ✨
          </span>
          <strong>TAG anlegen</strong>
          <span>Neuen TAG aus deinem Kontingent</span>
        </button>
      </div>
      <p className="admin-note">
        Alle Wege landen in deinem Konto. Ein TAG, der dir bereits gehört, wird nicht erneut übernommen.
      </p>
    </section>
  );
}
