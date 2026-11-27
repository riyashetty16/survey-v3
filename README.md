# arys-survey-v3

Frontend-only React + Vite rider survey. Run: `npm install && npm run dev`.

- Survey: `/`   Admin: `/#/admin` (passcode from `VITE_ADMIN_PASS`, default `arys`)
- Wording and placeholder values: `src/config.js`
- All storage is browser localStorage, isolated in `src/lib/store.js` (swap point for a backend)
