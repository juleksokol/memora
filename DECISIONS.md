# Decyzje

Miejsca, których specyfikacja nie rozstrzygała, oraz świadome odstępstwa.

## Technologia

- **TypeScript 6 zamiast 7.** `typescript-eslint` nie obsługuje jeszcze wersji 7.
- **Czcionki w paczce aplikacji**: Atkinson Hyperlegible Next (interfejs) i Literata (treść kart). Są czytelne, mają polskie znaki i działają offline.
- **Firebase ładuje się dopiero, gdy jest skonfigurowany**, więc bez chmury nie obciąża startu.
- **Nowa nazwa bazy (`memora-app`).** Stara baza `memora` jest tylko odczytywana, dlatego powrót do poprzedniej wersji nie grozi utratą danych.

## Dane

- `CardState` ma to samo `id` co karta i powstaje przy pierwszej ocenie. Mniej rekordów to mniej zapisów w Firestore.
- „Cofnij ocenę” nie usuwa wpisu z `ReviewLog`, tylko dopisuje wpis znoszący (`undoOf`). Dziennik pozostaje tylko dopisywany.
- Usunięte rekordy znikają z dysku po dobie, jeśli urządzenie nie jest połączone z kontem. Po połączeniu zostają jako znaczniki dla innych urządzeń.
- Limit obrazka po kompresji to 900 KB, a audio 400 KB. Oba mieszczą się w dokumencie Firestore (1 MiB).

## Powtórki

- Interwał liczony jest ze współczynnika EF sprzed oceny i zaokrąglany do najbliższego dnia.
- Po „Nie umiem” karta jest nadal na dziś, a następna udana ocena używa kolumny „Nowa karta”.
- Licznik pomyłek rośnie najwyżej raz na sesję, przy pierwszej ocenie.
- Udana ocena karty, która była już dziś zaplanowana na później, nie wydłuża interwału drugi raz. Inaczej kilka sesji jednego dnia sztucznie „opanowałoby” kartę.
- Limit nowych kart jest wspólny dla wszystkich zestawów.
- Procent opanowania to karty z interwałem co najmniej 21 dni podzielone przez wszystkie. Pasek pokazuje też karty w trakcie nauki.

## Tryby nauki

- W Fiszkach, tak jak w Turbo, oceniać można dopiero po odsłonięciu odpowiedzi.
- Test i Dopasowanie nie zmieniają harmonogramu ani dziennika powtórek, bo specyfikacja przewiduje to tylko dla Fiszek, Turbo i Nauki.
- Dopasowanie działa w obrębie jednego zestawu, bo rekord należy do zestawu. Potrzebne są co najmniej 4 pary.
- Odpowiedzi dłuższych niż 60 znaków lub wieloliniowych nie trzeba wpisywać. Nauka używa wtedy wyboru lub prawdy/fałszu, a Test innego zaznaczonego typu pytania.
- Autopilot zapisuje sesję bez ocen.
- Obrazek należy do strony z definicją, audio do strony z terminem, a przykład i notatka do odpowiedzi.

## Treść, import i eksport

- Wklejony HTML jest wyświetlany jako zwykły tekst. Wynik Markdowna przechodzi dodatkowo przez DOMPurify, a wzory są wstawiane dopiero potem.
- Import rozpoznaje też materiały „pytanie, a pod nim odpowiedź”. Odpowiedź może mieć akapity, listy i kod, numeracja może zaczynać się od nowa w każdym dziale, a nazwa działu trafia do notatki. Ręczny wybór separatora wyłącza to rozpoznawanie.
- Tekst wklejony ze strony lub dokumentu jest brany w wersji sformatowanej tylko wtedy, gdy ma taki układ. W pozostałych przypadkach liczy się zwykły tekst.
- Eksport TXT ma nagłówek `#memora-txt 1` i oznacza tabulatory oraz nowe linie wewnątrz pól, dzięki czemu nic nie ginie. TXT i CSV nie zawierają mediów, zawiera je JSON.
- Wczytanie kopii w trybie „scal” przywraca także rekordy usunięte po jej utworzeniu.

## Synchronizacja

- Wszystkie rekordy są w jednej kolekcji `users/{uid}/records`. Jeden kursor czasu serwera wystarcza, żeby pobrać tylko zmiany.
- Wygrywa nowszy `updatedAt`. Jeśli chmura ma starszą wersję, urządzenie wysyła swoją ponownie.
- Przy zmianie konta aplikacja pyta, co zrobić z danymi na urządzeniu. Przed zastąpieniem pobiera ich kopię.
- Przy pierwszej synchronizacji przenoszone są też dane z kolekcji poprzedniej wersji. Stare dokumenty zostają w chmurze.
