// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import vaultTemplate from "../../public/templates/vault-standard.tagcontent.json";
import type { TagContentDocument } from "../domain/types";
import { ProjectionPanel } from "./ProjectionPanel";

afterEach(cleanup);
beforeEach(() => window.localStorage.clear());

const clone = () => structuredClone(vaultTemplate) as unknown as TagContentDocument;

describe("Projektion – Anzeige der Publish-Ausgabe", () => {
  it("zeigt Kennzahlen und das Dokument mit TAG-Bezug", () => {
    const { container } = render(<ProjectionPanel doc={clone()} tagId="abc123" tagNumericId="1" />);
    const text = container.textContent ?? "";

    expect(text).toContain("Blöcke");
    expect(text).toContain("dynamisch");
    expect(text).toContain("von 128 KiB");
    expect(text).toContain("diese Bytes schreibt der Publish");

    const json = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(json.value).toContain('"schema": "myqr24-tag-content-v2"');
    expect(json.value).toContain('"tagId": "abc123"');
    expect(json.value).toContain('"tagNumericId": "1"');
    expect(json.value).toContain('"revision": 1');
    expect(json.value).toContain('"vault"');
  });

  it("kennzeichnet die Ausgabe ohne TAG-Bezug als unvollständig", () => {
    const { container } = render(<ProjectionPanel doc={clone()} />);
    expect(container.textContent).toContain("TAG-ID im Publish-Dialog auflösen");
    expect(container.textContent).not.toContain("diese Bytes schreibt der Publish");

    const json = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(json.value).toContain('"view"');
    expect(json.value).not.toContain('"tagId"');
    expect(json.value).not.toContain('"revision"');
  });

  it("übernimmt die Revision und merkt sie sich", () => {
    const { container } = render(<ProjectionPanel doc={clone()} tagId="abc123" tagNumericId="1" />);
    const input = container.querySelector('input[aria-label="Revision der Projektion"]') as HTMLInputElement;
    expect(input.value).toBe("1");

    fireEvent.change(input, { target: { value: "7" } });

    expect(window.localStorage.getItem("myqr24.tcd.projection.revision")).toBe("7");
    const json = container.querySelector("textarea") as HTMLTextAreaElement;
    expect(json.value).toContain('"revision": 7');
  });
});
