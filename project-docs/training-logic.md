# Trainingslogik

Was die App beim Training vorschlägt, zählt und feiert. Regeln und Code gehören zusammen: Wer hier etwas
ändert, ändert auch die Datei daneben und ihre Tests in `src/features/workouts/__tests__/`.

## Der Trainer (`progression.ts`, `coaching.ts`)

Eine reine Funktion für Handy, Server und Watch. Sie bekommt die letzten 8 Trainings einer Übung
(`exercise-history.ts`) und antwortet mit Gewicht und Wiederholungen je Satz und **einem** Grund
(`workouts.coach.*`), der in der Übungskarte steht. Geprüft wird in dieser Reihenfolge:

| Lage | Vorschlag |
|---|---|
| 28 Tage Pause oder mehr | Letztes Gewicht minus 10 %, ab 56 Tagen minus 20 % |
| 14 bis 27 Tage Pause | Letzte Werte wiederholen |
| Alle Sätze mit dem höchsten Gewicht am oberen Ende des Bereichs | Ein Schritt schwerer, Wiederholungen ans untere Ende |
| … und dabei RPE höchstens 7, oder das Gewicht war schon einmal höher | Zwei Schritte auf einmal (bei RPE nur, wenn das höchstens 5 % sind) |
| 3 Trainings in Folge ohne Fortschritt | Minus 10 %, dann neu steigern |
| Sonst | Gleiches Gewicht, eine Wiederholung mehr |

- **Bereich:** aus dem Plan, sonst aus den letzten Trainings geschätzt (4–6, 6–10, 10–15, 15+).
- **Schritt:** aus den benutzten Gewichten gelesen (2 oder 2,5 kg Hanteln, 5-kg-Stapel); die Tasten ± nutzen
  denselben. Ist der Schritt mehr als 10 % des Gewichts, braucht es vorher zwei Wiederholungen extra.
- **Abgebrochenes Training** (mindestens zwei Sätze weniger als davor) löst keine Steigerung aus.
- **Leichtere Sätze** am Ende (Back-off) steigern für sich, nie über den schwersten Satz.
- **Körpergewicht** ohne Zusatzgewicht: nur mehr Wiederholungen.

### Während des Trainings (`adaptToToday`)

Was heute gehoben wurde, zählt mehr als der Plan. Satz unter dem Bereich: nächster leichter (über das geschätzte
1RM). Deutlich mehr als nötig oder RPE höchstens 6: nächster einen Schritt schwerer. Anderes Gewicht gewählt: die
übrigen Sätze ziehen mit.

Leere Felder zeigen den Vorschlag. Ein Tipp auf den großen Knopf trägt genau die Werte ein, die darauf stehen.

## Heute (`today.ts`)

`resolveToday` entscheidet, was der Startbildschirm anbietet: laufendes Training, heutiger Tag, sonst ein in dieser
Woche verpasster Tag (bis 3 Tage zurück), sonst Ruhetag. Pläne ohne feste Wochentage laufen reihum. Zuordnung über
`planSessionId`, bei alten Trainings über den Namen.

**Vergessene Trainings:** Was 6 Stunden nach dem Start noch offen ist, gilt als vergessen. Beim nächsten Start
schließt `housekeeping.ts` es mit der Zeit des letzten Satzes. Ein Start mit `resume: true` öffnet ein laufendes
Training desselben Tages wieder, statt ein zweites anzulegen. Nachgesendete Offline-Starts schicken nie `resume`.

**Starten geht immer.** Antwortet der Server nicht binnen 6 s, mit einem Serverfehler oder mit abgelaufener Anmeldung, läuft
das Training auf dem Gerät und wird später hochgeladen (`src/lib/offline/start-plan-session.ts`). Hat der Server es doch noch
angelegt, entfernt das Nachsenden dieses unberührte Doppel. Der Plan mit Übungen wird beim Öffnen der Startseite gespeichert.

## Pausen (`watch-connectivity.ts`, Swift: `WatchAPIProxy.swift`)

Die Pause beginnt mit dem ersten abgehakten Satz, nicht mit dem Training. Nach Aufwärmsätzen höchstens 60 Sekunden,
im Supersatz erst nach der letzten Übung, nach dem letzten Satz eines Plantrainings keine mehr.

## Rekorde (`src/lib/personal-record.ts`)

Ein Rekord ist ein Satz, der alle davor beim geschätzten 1RM (Epley) schlägt. Nach jeder Änderung wird die Reihe der
Übung neu berechnet: Ein korrigierter Tippfehler verschwindet also auch aus den Rekorden. Gefeiert wird erst ab dem
zweiten Training einer Übung.

## Abschluss (`workout-end.ts`, `POST /api/workouts/:id/complete`)

Vergleich mit dem letzten Training **desselben Plantags**. Das Ende ist die echte Zeit (`completedAt` vom Gerät),
auch wenn erst später Netz da war. „Nächstes Mal schwerer“ listet, was der Trainer beim nächsten Mal erhöht.

## Auswertung

Wochen und Tage gelten in der Zeitzone des Servers (`localDateKey`), Wochenbeginn Montag. Der Hinweis auf zu viel
Training kommt ab 18 Trainings in 21 Tagen; vier oder fünf pro Woche sind normal.

## Grenzen

Startet die Watch ohne iPhone und ohne Netz, zeigt sie die letzten Werte statt eines Vorschlags; der Trainer läuft
auf dem Server.
