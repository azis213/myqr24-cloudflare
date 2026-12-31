import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { fixtureTagList } from "../../mocks/adminFixtures";
import { TagsView, type TagsViewProps } from "./TagsView";

const noop = () => undefined;

const baseProps: TagsViewProps = {
  query: "",
  onQueryChange: noop,
  status: [],
  sort: "updated",
  free: false,
  state: { kind: "ready", data: fixtureTagList },
  activeFilters: [],
  onSortChange: noop,
  onArtChange: noop,
  onToggleStatus: noop,
  onToggleFree: noop,
  onRemoveFilter: noop,
  onReset: noop,
  onRetry: noop,
};

const render = (props: Partial<TagsViewProps> = {}) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={["/accounts/tags"]}>
      <TagsView {...baseProps} {...props} />
    </MemoryRouter>,
  );

describe("TagsView", () => {
  it("zeigt Kopf, Suche und Sortierung ohne eigenen Anlege-Button", () => {
    const html = render();

    expect(html).toMatch(/<h1[^>]*>Meine Tags<\/h1>/);
    expect(html).toContain("Suche: Name oder TAG-ID");
    expect(html).toContain("Zuletzt geändert");
    // Der Weg zu neuen TAGs liegt im Menü (Sidebar), nicht auf der Übersicht.
    expect(html).not.toContain('href="/accounts/tags/new"');
    expect(html).not.toContain("+ TAG hinzufügen");
  });

  it("gruppiert die Fixture-TAGs mit Zähler in der Überschrift", () => {
    const html = render();

    expect(html).toContain("AKTIV · 1");
    expect(html).toContain("FREE-TEST · 1");
    expect(html).toContain("ENTWURF · 1");
    expect(html).not.toContain("ABGELAUFEN");
    expect(html).not.toContain("GESPERRT");
  });

  it("zeigt den Ladezustand als Skelett", () => {
    const html = render({ state: { kind: "loading" } });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("tag-row--skeleton");
    expect(html).not.toContain("AKTIV ·");
  });

  it("zeigt den Fehlerzustand mit Wiederholen", () => {
    const html = render({ state: { kind: "error", message: "Liste konnte nicht geladen werden." } });
    expect(html).toContain('role="alert"');
    expect(html).toContain("Liste konnte nicht geladen werden.");
    expect(html).toContain("Erneut versuchen");
  });

  it("zeigt den Leerzustand mit Filter-Reset und Menü-Hinweis", () => {
    const html = render({
      state: { kind: "ready", data: { items: [], counts: { limit: 0, freeTest: 0, active: 0, draft: 0, expired: 0, suspended: 0 }, nextCursor: null } },
    });

    expect(html).toContain("Keine TAGs für diese Auswahl.");
    expect(html).toContain("Filter zurücksetzen");
    expect(html).toContain("Seitenleiste");
    expect(html).not.toContain("Ersten TAG anlegen");
  });

  it("zeigt aktive Filter als entfernbare Chips", () => {
    const html = render({
      activeFilters: [
        { key: "q", label: "Suche: Koffer" },
        { key: "free", label: "nur Free" },
      ],
      status: ["active"],
    });

    expect(html).toContain("Suche: Koffer");
    expect(html).toContain("nur Free");
    expect(html).toContain("Zurücksetzen");
    expect(html).toContain("chip--removable");
  });

  it("markiert gewählte Statusfilter als gedrückt", () => {
    const html = render({ status: ["active"] });
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("chip--active");
  });
});
