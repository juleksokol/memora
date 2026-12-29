# Memora

Osobista aplikacja PWA do nauki fiszek: active recall i powtórki w odstępach (SM-2). Najkrótsza droga: „Szybki import” → skopiuj prompt → wklej odpowiedź AI → „Ucz się teraz”.

Dane są w przeglądarce (IndexedDB), więc aplikacja działa bez internetu i bez konta. Firebase jest opcjonalny i służy tylko do synchronizacji między urządzeniami. Uzasadnienia wyborów są w [DECISIONS.md](DECISIONS.md).

## Uruchomienie lokalne

Potrzebny jest Node.js 22 lub nowszy.

```bash
npm install
npm run dev        # http://localhost:5173
```

Wersja produkcyjna, z działaniem offline:

```bash
npm run build
npm run preview    # http://localhost:4173
```

## Firebase (opcjonalnie)

Nazwy w konsoli Firebase czasem się zmieniają, ale kolejność pozostaje ta sama. Wystarczy darmowy plan Spark.

1. Wejdź na <https://console.firebase.google.com> i utwórz projekt.
2. **Authentication → Sign-in method**: włącz **Google** oraz **Email/Password**.
3. **Firestore Database → Create database**: wybierz edycję Standard, region w Europie i tryb produkcyjny.
4. W zakładce **Rules** bazy wklej zawartość pliku [`firestore.rules`](firestore.rules) i kliknij **Publish**. Bez tego synchronizacja zgłosi brak uprawnień.
5. **Project settings → Your apps**: dodaj aplikację webową i przepisz jej konfigurację do pliku `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

   | Zmienna | Pole w konfiguracji Firebase |
   |---|---|
   | `VITE_FIREBASE_API_KEY` | `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `VITE_FIREBASE_PROJECT_ID` | `projectId` |
   | `VITE_FIREBASE_APP_ID` | `appId` |

6. **Authentication → Settings → Authorized domains**: dodaj domenę z Vercela, np. `memora-gold.vercel.app` (bez `https://` i bez ukośnika). Jeśli chcesz logować się także lokalnie, sprawdź, czy na liście jest `localhost`. Bez tego wpisu logowanie przez Google się nie uda.

Te cztery wartości trafiają do kodu strony i nie są hasłami. Danych pilnują reguły Firestore.

Z aplikacji korzysta jedna osoba, ale rejestracja e-mailem jest otwarta. Po założeniu swojego konta możesz wyłączyć tworzenie kont w ustawieniach Authentication.

## Publikacja: GitHub i Vercel

1. Wypchnij kod do repozytorium na GitHubie.
2. Na <https://vercel.com> wybierz **Add New → Project** i zaimportuj repozytorium. Preset Vite wykryje się sam, a przekierowanie tras jest w `vercel.json`.
3. Jeśli używasz Firebase, dodaj cztery zmienne `VITE_FIREBASE_*` w **Settings → Environment Variables**.
4. Kliknij **Deploy**. Po każdej zmianie zmiennych potrzebny jest nowy deploy, bo wartości są wbudowywane w czasie budowania.
5. Dodaj domenę z Vercela do Firebase (punkt 6 wyżej).

Każdy push do `main` publikuje nową wersję. Otwarta aplikacja pokaże pasek „Odśwież”, ale nie podczas nauki.

## Przejście z poprzedniej wersji Memory

- Przy pierwszym uruchomieniu aplikacja kopiuje dane z bazy poprzedniej wersji. Starej bazy nie usuwa.
- Dane starej wersji z chmury są przenoszone przy pierwszej synchronizacji. Reguły i zmienne Firebase pozostają takie same.
- Kopie `.json` ze starej wersji można wczytać w ustawieniach.
- Zainstalowana stara wersja może pokazać się jeszcze raz. Zamknij wszystkie jej karty i okna, a potem otwórz ją ponownie.

## Testy

```bash
npm run typecheck
npm run lint
npm test             # logika: SM-2, parser, scalanie, baza
npm run e2e          # przeglądarka: najważniejsze scenariusze, 360 px, dostępność, offline
npm run test:sync    # synchronizacja i reguły na emulatorze Firebase
npm run e2e:sync     # logowanie i dwa urządzenia w przeglądarce, na emulatorze
```

- Przed `e2e` uruchom raz `npx playwright install chromium`. Możesz też wskazać zainstalowaną przeglądarkę zmienną `CHROMIUM_PATH`.
- `test:sync` i `e2e:sync` wymagają Javy 25 w `PATH`. Nie potrzebują prawdziwego projektu Firebase.

## Budowa

| Katalog | Zawartość |
|---|---|
| `src/lib` | czyste funkcje: powtórki, kolejka, parser, ocenianie, scalanie, eksport |
| `src/db` | baza Dexie i wszystkie operacje zapisu |
| `src/sync` | logowanie i synchronizacja |
| `src/study` | tryby nauki |
| `src/pages`, `src/ui` | strony i wspólne elementy |
| `src/strings.ts` | wszystkie teksty interfejsu |

Zmiana schematu bazy: dodaj kolejne `version(n)` w `src/db/db.ts`. Istniejących wersji nie zmieniaj.
