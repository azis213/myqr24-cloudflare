/**
 * Demo-Seite für einen frisch angelegten oder geclaimten Redirect-TAG ohne
 * Inhalte (Refinement D-R, Tag-Claiming-Spezifikation § 4.1).
 *
 * Der TAG ist `public`; die Seite nennt nur die Kennung, erklärt den TAG-Typ und
 * verlinkt auf die Plattform. Sie ist der Default, bis der Besitzer Inhalte
 * hinterlegt.
 */
export interface RedirectDemoPageProps {
  tagId: string;
}

export function RedirectDemoPage({ tagId }: RedirectDemoPageProps) {
  return (
    <main className="tag-page">
      <section className="status-page">
        <p className="eyebrow">Redirect-TAG</p>
        <h1>Dein TAG ist bereit.</h1>
        <p>
          Dieser TAG ist ein <strong>Redirect-TAG</strong>. Seine Kennung lautet <code>{tagId}</code>.
        </p>
        <p>
          myQR24 verbindet physische QR- und NFC-TAGs mit digitalen Informationen. Später kannst du
          hier ein Ziel, Texte, Bilder oder eine PIN hinterlegen.
        </p>
        <a className="button button-primary" href="https://www.myqr24.com/">
          Mehr über myQR24
        </a>
      </section>
    </main>
  );
}
