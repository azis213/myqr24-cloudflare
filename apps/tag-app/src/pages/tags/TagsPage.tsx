import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { TagType, TagStatus } from "../../api/types";
import { fetchTags, type TagSort } from "../../api/tags";
import { ApiError } from "../../api/client";
import { TagsView, type TagsViewState } from "./TagsView";

/**
 * „Meine Tags" (Umsetzungsplan T3, Spezifikation §5).
 *
 * Der URL-Zustand ist die einzige Quelle der Filter:
 * `?q=&sort=&status=&tagType=&region=&free=`. Damit sind Ansichten teilbar und der
 * Zurück-Button funktioniert. Das Markup liegt in `TagsView` (testbar ohne
 * Effekte), hier steht nur Laden und Zustand.
 */

const ART_VALUES: TagType[] = ["event", "content", "text", "lost-found", "redirect"];
const STATUS_VALUES: TagStatus[] = ["active", "draft", "limited", "suspended"];
const SORT_VALUES: TagSort[] = ["updated", "created", "expiry", "name", "storage"];

const ART_LABELS: Record<TagType, string> = {
  event: "Veranstaltung",
  content: "Inhalte",
  text: "Text",
  "lost-found": "Lost & Found",
  redirect: "Weiterleitung",
};

const STATUS_LABELS: Partial<Record<TagStatus, string>> = {
  active: "Aktiv",
  draft: "Entwurf",
  limited: "Abgelaufen",
  suspended: "Gesperrt",
};

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

export interface TagsPageProps {
  /** Nur für Tests: Antwort ohne Netzwerk. */
  load?: typeof fetchTags;
}

export function TagsPage({ load = fetchTags }: TagsPageProps) {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<TagsViewState>({ kind: "loading" });
  const [query, setQuery] = useState(() => params.get("q") ?? "");

  const status = (params.get("status") ?? "")
    .split(",")
    .map((value) => pick(value.trim(), STATUS_VALUES))
    .filter((value): value is TagStatus => value !== undefined);
  const tagType = pick(params.get("tagType"), ART_VALUES);
  const sort = pick(params.get("sort"), SORT_VALUES) ?? "updated";
  const free = params.get("free") === "true";

  // Suche entprellen: nicht jeder Tastendruck löst eine Anfrage aus.
  useEffect(() => {
    const current = params.get("q") ?? "";
    if (current === query) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (query.trim()) next.set("q", query.trim());
      else next.delete("q");
      setParams(next, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [query, params, setParams]);

  const requestKey = params.toString();

  const reload = useCallback(() => {
    const controller = { cancelled: false };
    setState({ kind: "loading" });
    void (async () => {
      try {
        const region = params.get("region");
        const data = await load({
          q: params.get("q") ?? undefined,
          ...(status.length > 0 ? { status } : {}),
          ...(tagType ? { tagType } : {}),
          sort,
          free,
          ...(region === "eu" || region === "world" ? { region } : {}),
        });
        if (!controller.cancelled) setState({ kind: "ready", data });
      } catch (error) {
        if (controller.cancelled) return;
        setState({
          kind: "error",
          message: error instanceof ApiError ? error.message : "Die Liste konnte nicht geladen werden.",
        });
      }
    })();
    return () => {
      controller.cancelled = true;
    };
    // Filter stammen aus `params`; `requestKey` deckt alle Änderungen ab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, load]);

  useEffect(() => reload(), [reload]);

  const update = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next, { replace: true });
  };

  const activeFilters = [
    params.get("q") ? { key: "q", label: `Suche: ${params.get("q")}` } : null,
    tagType ? { key: "tagType", label: ART_LABELS[tagType] } : null,
    ...status.map((value) => ({ key: `status:${value}`, label: STATUS_LABELS[value] ?? value })),
    free ? { key: "free", label: "nur Free" } : null,
  ].filter((entry): entry is { key: string; label: string } => entry !== null);

  const reset = () => {
    setQuery("");
    setParams(new URLSearchParams(), { replace: true });
  };

  return (
    <TagsView
      activeFilters={activeFilters}
      tagType={tagType}
      free={free}
      onArtChange={(value) => update((next) => (value ? next.set("tagType", value) : next.delete("tagType")))}
      onQueryChange={setQuery}
      onRemoveFilter={(key) =>
        update((next) => {
          if (key === "q") {
            next.delete("q");
            setQuery("");
          } else if (key === "free") {
            next.delete("free");
          } else if (key.startsWith("status:")) {
            const remaining = status.filter((entry) => entry !== key.slice("status:".length));
            if (remaining.length > 0) next.set("status", remaining.join(","));
            else next.delete("status");
          } else {
            next.delete(key);
          }
        })
      }
      onReset={reset}
      onRetry={() => void reload()}
      onSortChange={(value) => update((next) => next.set("sort", value))}
      onToggleFree={() => update((next) => (free ? next.delete("free") : next.set("free", "true")))}
      onToggleStatus={(value) =>
        update((next) => {
          const current = new Set(status);
          if (current.has(value)) current.delete(value);
          else current.add(value);
          if (current.size > 0) next.set("status", [...current].join(","));
          else next.delete("status");
        })
      }
      query={query}
      sort={sort}
      state={state}
      status={status}
    />
  );
}
