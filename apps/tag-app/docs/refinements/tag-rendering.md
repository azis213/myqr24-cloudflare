Ich habe in der tag-app nun 2 TAGs als Benutzer erstellt. Ich möchte nun das Rendering weiter entwickeln.
Als Beispiel möchte ich https://app-staging.myqr24.com/tags/g3brcxowbb verwenden.


Wir arbeiten nun am Rendering unsere TAG-APP unter apps\tag-app weiter. Ziel ist, das wir für bestimmte TAG-Types wie Lost&Found oder Weiterleitungs-Link die Daten für diese TAG-Arten sehr einfach erfassen können. Dazu möchte ich zunächst, das pro TAG-Typ eine eigene Ansicht für den TAG Owner erstellt wird. D.h. es soll nun die Details zu einem Lost&Found TAG bearbeiten. Im Prinzip brauche ich nicht das gleiche Untermenü pro TAG-TYP.


Wir haben im Prinzip 2 verschiedene TAG-Ranges. Einmal die vom routing, die die Ranges enthält, die freigeschaltet sind und einen redirect auf ein default Ziel pro gruppen routing range haben.
In der TAG-App brauchen wir eine verfeinerung von den gruppen in TAG-Ranges mit eigenschaften.
In der Datei `apps\tag-app\scripts\tag-ranges\tag-ranges.json` mit den TAG-Ranges habe ich nun eine weitere Range definiert mit lost&found als default TAGs.
