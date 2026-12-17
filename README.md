# First-quiz-spil

Multiplayer-quiz: en computer er vært på storskærm, og spillerne svarer på mobilen.
Bygget med React, Vite og Supabase (database og Realtime).

## Sådan spiller man
1. Åbn siden på computeren, vælg **Vær vært** og **Opret spilrum**.
2. Spillerne scanner QR-koden og skriver deres navn.
3. Tryk **Start spillet**. 10 spørgsmål, 20 sekunder pr. spørgsmål.

Point for rigtigt svar: 500 + op til 500 ekstra for at svare hurtigt.

## Kør lokalt
    npm install
    npm run dev

## Udgivelse
Hvert push til `main` udgives automatisk med GitHub Actions.
Første gang: **Settings → Pages → Source: GitHub Actions**.

## Spørgsmål
Ret i tabellen `questions` i Supabase (Table Editor). `correct_index` er 0-3,
hvor 0 er første svarmulighed.

## Filer
- `src/views/Host.jsx` storskærmen
- `src/views/Play.jsx` mobilen
- `src/lib/useGame.js` synkronisering og nedtælling
- `supabase/migrations/` databasen (allerede oprettet i projektet)
- `supabase/tests/` test af spillogikken i en lokal Postgres
