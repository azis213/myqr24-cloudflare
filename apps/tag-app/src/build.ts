/**
 * Kennung des geladenen Bundles.
 *
 * Der Produktions-Build lädt `/assets/index-<hash>.js` und
 * `/assets/index-<hash>.css`. Die Hashes sind die zuverlässigste Auskunft
 * darüber, welche Fassung eine lange laufende PWA tatsächlich ausführt – ein
 * Deploy allein lädt kein neues JavaScript.
 *
 * TODO(production): Build-Stempel vor dem Production-Release entfernen (O-7).
 */
export function parseBuildId(src: string | undefined | null): string {
  if (!src) return "dev";
  const match = /\/index-([A-Za-z0-9_-]+)\.js(?:[?#]|$)/.exec(src);
  return match?.[1] ?? "dev";
}

export function parseStyleId(href: string | undefined | null): string {
  if (!href) return "dev";
  const match = /\/index-([A-Za-z0-9_-]+)\.css(?:[?#]|$)/.exec(href);
  return match?.[1] ?? "dev";
}

export function buildId(): string {
  if (typeof document === "undefined") return "dev";
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  const style = document.querySelector<HTMLLinkElement>(
    'link[rel="stylesheet"][href*="/assets/index-"]',
  );
  const js = parseBuildId(script?.src);
  const css = parseStyleId(style?.href);
  return css === "dev" ? js : `${js} · ${css}`;
}
