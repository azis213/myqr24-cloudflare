// Einmal-Skript: normalisiert die Aktionen der Beispiel-Templates auf die
// Katalog-Defaults (Galerie: Gäste laden hoch, Owner löscht; Dokumente/Bild/
// Dokument: alles beim Owner). Aufruf: node scripts/normalize-actions.cjs
const fs = require("node:fs");
const path = require("node:path");

const actions = {
  gallery: {
    upload: {
      enabled: true,
      principals: ["guest", "owner"],
      acceptedTypes: ["image"],
      maxItemsPerPrincipal: 12,
      maxFileSizeMb: 10,
      afterUpload: "quarantine",
    },
    download: { enabled: true, principals: ["scanner", "guest", "owner"] },
    delete: { enabled: true, principals: ["owner"] },
  },
  documents: {
    upload: {
      enabled: true,
      principals: ["owner"],
      acceptedTypes: ["document"],
      maxItemsPerPrincipal: 16,
      maxFileSizeMb: 25,
      afterUpload: "ready",
    },
    download: { enabled: true, principals: ["scanner", "guest", "owner"] },
    delete: { enabled: true, principals: ["owner"] },
  },
  image: {
    upload: {
      enabled: true,
      principals: ["owner"],
      acceptedTypes: ["image"],
      maxItemsPerPrincipal: 12,
      maxFileSizeMb: 10,
      afterUpload: "ready",
    },
    delete: { enabled: true, principals: ["owner"] },
  },
  document: {
    upload: {
      enabled: true,
      principals: ["owner"],
      acceptedTypes: ["document"],
      maxItemsPerPrincipal: 12,
      maxFileSizeMb: 25,
      afterUpload: "ready",
    },
    delete: { enabled: true, principals: ["owner"] },
  },
};

const files = [
  "public/templates/vault-standard.tagcontent.json",
  "public/templates/lost-found-standard.tagcontent.json",
  "public/templates/examples/wedding-garden/template.tagcontent.json",
  "public/templates/examples/wedding-party/template.tagcontent.json",
  "public/templates/examples/maintenance-heat-pump/template.tagcontent.json",
  "public/templates/examples/lost-found-luggage/template.tagcontent.json",
];

for (const file of files) {
  const target = path.join(__dirname, "..", file);
  const document = JSON.parse(fs.readFileSync(target, "utf8"));
  let changed = 0;
  for (const element of document.elements) {
    const defaults = actions[element.elementType];
    if (!defaults) continue;
    element.actions = structuredClone(defaults);
    changed += 1;
  }
  if (changed > 0) {
    fs.writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
    console.log(`${file}: ${changed} Aktion(en) gesetzt`);
  }
}
