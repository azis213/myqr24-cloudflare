import type { Principal, Visibility } from "./types";

/**
 * Sichtbarkeitsregel der Content-Route (identisch zu
 * `apps/tag-app/workers/tag-content/principal.ts`).
 *
 * `public` → alle; `shared` → nicht `scanner`; `private`/`ownerOnly` → nur
 * `owner`. `viewAs` verengt immer nur, es erweitert nie.
 */
export function isVisibleToPrincipal(visibility: Visibility, principal: Principal): boolean {
  if (visibility === "public") return true;
  if (visibility === "shared") return principal !== "scanner";
  return principal === "owner";
}

/** Session-Scope → Prinzipal (Owner-Sessions folgen mit dem Owner-Gate). */
export function principalFromScope(scope: "public" | "pin" | "login"): Principal {
  return scope === "public" ? "scanner" : "guest";
}

/** Rollen, die dieser Session-Scope anfordern darf (`viewAs`). */
export function allowedPrincipalsForScope(scope: "public" | "pin" | "login"): Principal[] {
  return scope === "public" ? ["scanner"] : ["scanner", "guest"];
}
