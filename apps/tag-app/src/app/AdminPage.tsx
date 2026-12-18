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
}

export function AdminPage({ title, children }: AdminPageProps) {
  return <AppShell title={title}>{children}</AppShell>;
}
