import type { ReactNode } from "react";
import { AppShell } from "./AppShell";
import { RequireSession } from "./RequireSession";

/**
 * Komposition für alle Verwaltungsseiten: erst Sitzung, dann Rahmen.
 *
 * Die Reihenfolge ist wichtig: Ohne Sitzung soll **keine** Seitenleiste mit
 * Kontodaten erscheinen, sondern sofort die Anmeldung (Spezifikation §3).
 */
export interface AdminPageProps {
  title: string;
  children: ReactNode;
}

export function AdminPage({ title, children }: AdminPageProps) {
  return (
    <RequireSession>
      <AppShell title={title}>{children}</AppShell>
    </RequireSession>
  );
}
