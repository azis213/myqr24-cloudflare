Wir verfeinern nun erstmal den edge-router im Ordner apps\edge-router.
Verwaltung der edge-router ranges. Die edge-router ranges sind nur dafür da um auf gültige nummern zu prüfen und später bei weiteren ranges einen direkt redirekt auf eine Ziel-URL zusammen mit der TAG-ID auszuführen.
In der Datei apps\edge-router\config\ranges.json werden diese Ranges definiert und in den KV übertragen.
Wir haben erstmal 3 Ranges definiert und sollen die Grenzen für gültig TAGs definieren.
Prüfe kurz, ob die bisherige Dokumentation und Implementierung dies so umsetzt.
Ich möchte dann für jede Range eine Ziel-URL definieren können, die für staging und production unterschiedlich ist.
