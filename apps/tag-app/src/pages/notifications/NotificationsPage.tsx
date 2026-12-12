/**
 * Benachrichtigungen (Umsetzungsplan T8).
 *
 * Die Kanäle stehen fest; gespeichert und versendet wird mit dem
 * Benachrichtigungs-Worker (`myqr24-notify`). Deshalb gibt es hier **keine**
 * Schalter, die nichts tun würden.
 */

const CHANNELS = [
  { event: "Fundmeldung eingegangen", channel: "E-Mail + Push", note: "sofort" },
  { event: "Test endet in 3 Tagen", channel: "E-Mail + Push", note: "3 Tage vorher" },
  { event: "Löschhinweis", channel: "E-Mail + Push", note: "14 Tage vorher" },
  { event: "Speicher fast voll (80 %)", channel: "E-Mail + Push", note: "bei Nutzung" },
  { event: "Zahlung erfolgreich oder abgelehnt", channel: "E-Mail", note: "nicht abschaltbar" },
  { event: "Verlängerung fällig", channel: "E-Mail", note: "30 Tage vorher" },
];

export function NotificationsPage() {
  return (
    <section className="admin-page">
      <p className="eyebrow">Benachrichtigungen</p>
      <h1>Was möchtest du erfahren?</h1>
      <p>
        Diese Ereignisse erreichen dich per E-Mail; Push kommt dazu, sobald die App installiert und
        die Berechtigung erteilt ist.
      </p>

      <div className="payments-table-scroll">
        <table className="payments-table">
          <thead>
            <tr>
              <th scope="col">Ereignis</th>
              <th scope="col">Kanal</th>
              <th scope="col">Wann</th>
            </tr>
          </thead>
          <tbody>
            {CHANNELS.map((entry) => (
              <tr key={entry.event}>
                <td>{entry.event}</td>
                <td>{entry.channel}</td>
                <td>{entry.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="admin-note">
        Schalter je Ereignis, Geräteliste und „Testbenachrichtigung senden" folgen mit dem
        Benachrichtigungs-Worker. Der Verlauf ist heute leer, weil noch keine Zustellung konfiguriert ist.
      </p>
    </section>
  );
}
