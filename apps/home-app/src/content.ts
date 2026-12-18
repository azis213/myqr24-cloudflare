/**
 * Inhalte der Startseite und der Unterseiten (deutsch).
 *
 * Bewusst als Daten und nicht als HTML: die Templates bleiben gleich, Texte
 * lassen sich prüfen, und die Tests können Pflichtangaben (Aussagen, Grenzen)
 * direkt gegen diese Datei prüfen. Alle Zahlen stammen aus
 * `Preis-und-Feature-Matrix.md` und `Plattform-Spezifikation.md`.
 */

export interface NavItem {
  label: string;
  href: string;
}

export interface Tier {
  id: string;
  name: string;
  price: number;
  term: string;
  tagLimit: string;
  features: string[];
  recommended: boolean;
}

export interface Preset {
  id: string;
  title: string;
  text: string;
  test: string;
}

export const NAV: NavItem[] = [
  { label: "Funktionen", href: "/de/funktionen" },
  { label: "Regionen", href: "/de/regionen" },
  { label: "Preise", href: "/de/preise" },
  { label: "Für Organisationen", href: "/de/fuer-organisationen" },
  { label: "Hilfe", href: "/de/hilfe" },
];

export const TIERS: Tier[] = [
  {
    id: "free",
    name: "Free",
    price: 0,
    term: "Testfenster 3–30 Tage",
    tagLimit: "10 TAGs, 1 aktiver Test-Slot",
    features: [
      "Alle Funktionen ausprobieren",
      "30 Bilder / 100 MB im Test",
      "Veranstaltung: 20 Bilder / 100 MB, Video 30 s",
      "Kein Download von Medien",
    ],
    recommended: false,
  },
  {
    id: "starter",
    name: "Starter",
    price: 5,
    term: "24 Monate",
    tagLimit: "5 bezahlte TAGs",
    features: [
      "Dynamic Link: 30 Zielwechsel pro Tag",
      "Lost & Found: 50 Meldungen pro Tag",
      "Verlängerung um 36 Monate möglich",
    ],
    recommended: false,
  },
  {
    id: "standard",
    name: "Standard",
    price: 10,
    term: "24 Monate",
    tagLimit: "10 bezahlte TAGs",
    features: [
      "Inhalte: 50 Bilder / 1 GB, 5 Dokumente",
      "Veranstaltung: 200 Bilder / 5 GB, Video 5 Min.",
      "Download für Besitzer und Gäste frei",
    ],
    recommended: false,
  },
  {
    id: "comfort",
    name: "Comfort",
    price: 15,
    term: "24 Monate",
    tagLimit: "25 bezahlte TAGs",
    features: [
      "200 Bilder / 5 GB, 20 Dokumente",
      "Verlauf mit Prüffristen und Belegen",
      "Empfohlen für Wartung und Übergaben",
    ],
    recommended: true,
  },
  {
    id: "premium",
    name: "Premium",
    price: 20,
    term: "24 Monate",
    tagLimit: "50 bezahlte TAGs",
    features: [
      "500 Bilder / 20 GB, 50 Dokumente",
      "Gästebuch und Chat: je 100 Beiträge pro Tag",
      "Zeitliche Freigaben: 20 pro Tag",
    ],
    recommended: false,
  },
  {
    id: "all",
    name: "All Inclusive",
    price: 50,
    term: "24 Monate",
    tagLimit: "fair use",
    features: [
      "2.000 Bilder / 100 GB",
      "Alle Funktionen ohne Einzelgrenzen",
      "Für Sammlungen und mehrere Standorte",
    ],
    recommended: false,
  },
];

export const FREE_FACTS: string[] = [
  "10 Free-TAGs pro Konto",
  "genau ein aktiver Test-Slot",
  "kein Download im Test",
  "nach dem Test 14 Tage Zeit zum Kauf",
];

export const PRESETS: Preset[] = [
  {
    id: "dynamic-link",
    title: "Dynamic Link",
    text: "Ein TAG, ein Ziel – und du änderst es, wann immer du willst. Ideal für Speisekarten, Aushänge und alles, was sich schnell ändert.",
    test: "14 Tage testbar",
  },
  {
    id: "lost-found",
    title: "Lost & Found",
    text: "Wer deinen Gegenstand findet, scannt und meldet ihn – ohne deine Telefonnummer zu sehen. Meldungen laufen bei dir zusammen.",
    test: "3 Tage testbar",
  },
  {
    id: "content-vault",
    title: "Content Vault",
    text: "Fotos, Dokumente und Hinweise direkt am Gegenstand: Bedienungsanleitung, letzte Wartung, Notfallblatt – mit Rechten pro Block.",
    test: "14 Tage testbar",
  },
  {
    id: "event",
    title: "Veranstaltung",
    text: "Gäste laden Fotos auf ein gemeinsames TAG – kein Gruppenchat, keine App-Installation. Der TAG bleibt nach dem Fest nutzbar.",
    test: "30 Tage testbar",
  },
];

export interface Step {
  n: number;
  title: string;
  text: string;
}

export interface Capability {
  title: string;
  text: string;
}

export interface Region {
  code: string;
  label: string;
  text: string;
}

export interface Addon {
  name: string;
  text: string;
}

export const STEPS: Step[] = [
  { n: 1, title: "TAG anlegen", text: "Konto erstellen, TAG anlegen – du bekommst eine TAG-ID und den QR-Code." },
  { n: 2, title: "Aufkleben", text: "QR-Code drucken und aufkleben – oder einen fertigen TAG per Claim-PIN übernehmen." },
  { n: 3, title: "Inhalt festlegen", text: "Ziel, Fundmeldung, Fotos oder Verlauf – du entscheidest, was der Scan zeigt." },
  { n: 4, title: "Scannen", text: "Wer scannt, sieht den aktuellen Stand. Änderungen wirken sofort, ohne neuen Aufkleber." },
];

export const CAPABILITIES: Capability[] = [
  { title: "Dynamic Link", text: "Ein Ziel pro TAG, jederzeit änderbar. 30 Wechsel pro Tag ab Starter." },
  { title: "Lost & Found", text: "Fundmeldung ohne Preisgabe privater Daten. 50 Meldungen pro Tag ab Starter." },
  { title: "Content Vault", text: "Textblöcke, Bilder und Dokumente mit Sichtbarkeit je Block." },
  { title: "Verlauf & Prüffristen", text: "Wartungen, Prüfungen und Übergaben mit Datum, Notiz und Beleg." },
  { title: "Zeitliche Freigabe", text: "Inhalte für 5, 15, 30 oder 60 Minuten freigeben – danach endet der Zugriff automatisch." },
  { title: "Gästebuch & Chat", text: "Beiträge und Rückfragen am TAG, moderierbar und ohne Konto für Gäste." },
];

export const REGIONS: Region[] = [
  {
    code: "eu",
    label: "Europa",
    text: "Konto, TAG, Inhalte, Freigaben und Tarif liegen in der Region Europa – eigene Datenbank, eigene Dateispeicher.",
  },
  {
    code: "world",
    label: "Welt",
    text: "Für Nutzung und Publikum außerhalb Europas. Ebenfalls getrennte Datenbank und getrennte Dateispeicher.",
  },
];

export const ADDONS: Addon[] = [
  { name: "Speicher-Paket", text: "+10 GB für einen TAG, sofort wirksam, gültig bis zum Laufzeitende." },
  { name: "Laufzeit-Verlängerung", text: "+36 Monate, eigenständiger Vorgang ohne Abo." },
  { name: "Event-Boost", text: "+100 Bilder und +5 GB für 7 Tage – gedacht für das Wochenende mit mehr Andrang." },
];

export interface FaqEntry {
  q: string;
  a: string;
}

export interface FooterColumn {
  title: string;
  links: NavItem[];
}

export const FAQ: FaqEntry[] = [
  {
    q: "Braucht der TAG Strom, Batterie oder eine App?",
    a: "Nein. Der TAG ist ein NFC-Chip oder ein QR-Code. Er wird gescannt und öffnet eine normale Webseite – ohne Installation, ohne Konto für Besucher.",
  },
  {
    q: "Was passiert, wenn ich im Test nicht kaufe?",
    a: "Der Free-Test endet, der TAG wird eingeschränkt. Du hast 14 Tage Zeit zu kaufen. Danach werden die Medien gelöscht; der TAG-Datensatz bleibt bestehen und ist jederzeit kaufbar.",
  },
  {
    q: "Kann ich einen TAG an eine andere Person übergeben?",
    a: "Ja. Die Übergabe wechselt nur den Besitzer: die TAG-ID bleibt gleich, der Aufkleber muss nicht getauscht werden. Laufende Meldungen und Sperren sind während der Übergabe geschützt.",
  },
  {
    q: "Wo liegen meine Daten?",
    a: "In der Region, die du beim Konto wählst: Europa oder Welt. Jede Region hat eine eigene Datenbank und eigene Dateispeicher, ohne automatischen Wechsel zwischen den Regionen.",
  },
  {
    q: "Kann ich Inhalte nur kurz freigeben?",
    a: "Ja. Freigaben laufen 5, 15, 30 oder 60 Minuten und enden automatisch. Das ist ab Premium verfügbar; die übrigen Blöcke bleiben davon unberührt.",
  },
  {
    q: "Was kostet die Verlängerung?",
    a: "Die Stufe wird einmalig bezahlt und gilt 24 Monate. Eine Verlängerung ist ein eigener Vorgang und verlängert um 36 Monate – kein Abo, keine automatische Abbuchung.",
  },
  {
    q: "Gibt es Downloads im Free-Modus?",
    a: "Nein. Solange ein TAG im Test läuft, ist kein Download von Bildern, Dokumenten oder Videos möglich – weder für dich noch für Gäste. Ab Standard ist der Download in den Grenzen der Stufe frei.",
  },
  {
    q: "Kann ich einen TAG mit bereits gedruckter ID kaufen?",
    a: "Ja. Vorproduzierte TAGs werden mit fest gedruckter ID ausgeliefert und beim Kauf deinem Konto zugeordnet. Die Aktivierung erfolgt über eine Claim-PIN.",
  },
];

export const HERO = {
  eyebrow: "NFC und QR ohne Abo",
  title: "Ein TAG. Jeder Zweck. Ein Scan.",
  lead:
    "Klebe einen TAG auf den Gegenstand, den Schlüsselbund oder die Anlage. Wer scannt, sieht den aktuellen Stand – Fundmeldung, Anleitung, Wartung oder Fotos. Du änderst den Inhalt jederzeit, ohne neuen Aufkleber.",
  checks: [
    "Einmalig zahlen, 24 Monate nutzbar",
    "10 TAGs kostenlos testen",
    "Daten in deiner Region",
  ],
  proofLabel: "Beispiel-TAG",
};

export const SECTION_COPY = {
  problem:
    "Heute hängt an jedem Gegenstand ein Zettel, ein Aufkleber oder gar nichts. Ändert sich etwas, muss jemand neu drucken. Mit einem TAG bleibt der Aufkleber, nur der Inhalt wandert mit.",
  claim:
    "Vorproduzierte TAGs tragen eine fest gedruckte ID. Beim Kauf ordnest du die ID deinem Konto zu und aktivierst sie mit der Claim-PIN – der Aufkleber liegt schon bereit, bevor du ihn brauchst.",
  transfer:
    "Ein TAG wechselt den Besitzer, nicht die Identität: Auto, Werkzeug oder Wohnung bleiben unter derselben TAG-ID erreichbar. Während der Übergabe sind Freigaben und Meldungen gesperrt.",
  release:
    "Manche Inhalte sind nicht für immer gedacht: Rechnungen, Zugangscodes, private Fotos. Gib sie für 5, 15, 30 oder 60 Minuten frei – danach endet der Zugriff automatisch.",
  maintenance:
    "Am Heizkessel, an der Maschine, am Aufzug: Jede Wartung bekommt einen Eintrag mit Datum, Ereignis, Notiz und Beleg. Wer davor steht, scannt und sieht den aktuellen Stand – ohne Ordner, ohne Rückfrage.",
  organizations:
    "Für Vereine, Praxen, Hausverwaltungen und Agenturen: mehrere TAGs unter einem Konto, einheitliche Vorlagen und eine Übersicht, die zeigt, welcher TAG wann zuletzt gescannt wurde.",
  regions:
    "Die Region wird beim Konto festgelegt. Sie bestimmt, wo Konto, TAG, Inhalte, Freigaben und Tarif liegen – nicht der Standort des Scanners.",
  closing: {
    title: "Ein TAG reicht, um es auszuprobieren.",
    text:
      "Konto anlegen, TAG erstellen, QR-Code drucken. Der Test ist kostenlos und braucht keine Zahlungsdaten.",
  },
};

export const FOOTER_COLUMNS: FooterColumn[] = [
  {
    title: "Produkt",
    links: [
      { label: "Funktionen", href: "/de/funktionen" },
      { label: "Preise", href: "/de/preise" },
      { label: "Regionen", href: "/de/regionen" },
      { label: "Für Organisationen", href: "/de/fuer-organisationen" },
    ],
  },
  {
    title: "Service",
    links: [
      { label: "Hilfe", href: "/de/hilfe" },
      { label: "Kontakt", href: "/de/kontakt" },
      { label: "Über uns", href: "/de/ueber-uns" },
    ],
  },
  {
    title: "Rechtliches",
    links: [
      { label: "Impressum", href: "/de/impressum" },
      { label: "Datenschutz", href: "/de/datenschutz" },
      { label: "AGB", href: "/de/agb" },
    ],
  },
];
