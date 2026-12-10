# StudySphere frontend

Plain HTML, CSS and JavaScript, with no framework or build step. `server.js` serves this folder, so just run
the backend (`npm run dev`) and open http://localhost:5000.

- `index.html`: the single page
- `css/styles.css`: design tokens (light and dark), layout and components
- `js/theme.js`: applies the saved light/dark theme before first paint
- `js/app.js`: router, API client, every screen (student, senior portal, admin)

Routes are hash-based: `#/dashboard`, `#/library`, `#/search?q=…`, `#/note/:id`, `#/upload`,
`#/edit/:id`, `#/profile`, `#/saved`, `#/notifications`, `#/subjects`, `#/coverage`, `#/admin`,
`#/senior/login`, `#/senior`, `#/senior/queue`, `#/senior/review/:id`, `#/senior/history`.

Fonts: Schibsted Grotesk (interface) and Kalam (only the Senior Verified seal and seniors' comments),
loaded from Google Fonts.
