/**
 * Einfache oeffentliche Ansicht eines Text-TAGs (`render_type='text'`).
 *
 * Der Text kommt aus `tag_routing.tag_text`; es gibt kein R2-Dokument und
 * keinen Rendering-Stack. Der Besitzer kann ihn im Account aendern.
 */
export interface TagTextPageProps {
  tagId: string;
  text: string;
}

export function TagTextPage({ tagId, text }: TagTextPageProps) {
  return (
    <main className="tag-page">
      <section className="status-page">
        <p className="eyebrow">Text-TAG</p>
        <h1>TAG {tagId}</h1>
        <p className="tag-text">{text.length > 0 ? text : "Fuer diesen TAG ist noch kein Text hinterlegt."}</p>
        <p className="hint">Dieses TAG ist ein Text-TAG. Der Text laesst sich im Account aendern.</p>
      </section>
    </main>
  );
}
