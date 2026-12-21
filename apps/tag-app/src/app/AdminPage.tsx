import type { ReactNode } from "react";
import { AppShell } from "./AppShell";

/**
 * Rahmen der Verwaltungsseiten.
 *
 * Die Sitzungsprüfung liegt **einmal** in der `/accounts`-Layout-Route
 * (`RequireSession` in `App.tsx`). Ohne Sitzung erscheint deshalb keine
 * Seitenleiste mit Kontodaten, sondern sofort die Anmeldung (Spezifikation §3).
 */
export interface AdminPageProps {
  title: string;
  children: ReactNode;
  /** Optionale rechte Spalte (ab 1280 px), z. B. TAG-Konfiguration. */
  aside?: ReactNode;
  asideLabel?: string;
}

export function AdminPage({ title, children, aside, asideLabel }: AdminPageProps) {
  return (
    <AppShell aside={aside} asideLabel={asideLabel} title={title}>
      {children}
    </AppShell>
  );
}
