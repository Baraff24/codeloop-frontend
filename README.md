# CodeLoop

Adaptive Python tutoring frontend built with React, Vite, and Tailwind CSS.

## Run locally with Django

1. Start the Django, PostgreSQL, Redis, and Celery services using the backend README. Seed the exercise catalog and create a verified student account. The backend's `seed_codeloop --demo-user` command creates the `codeloop-demo` account with the password you supply.
2. In the frontend project, install dependencies and start Vite.

   ```bash
   npm install
   npm run dev
   ```

3. Open [http://localhost:3000](http://localhost:3000). Create an account from the home or sign-in page, then follow the verification link before signing in. With the local console email backend, find the link in `docker compose logs app`. You can also sign in directly with the verified demo account `demo@codeloop.example`.

Vite forwards `/api/v1/` to Django at `http://127.0.0.1:8000`. Set `CODELOOP_API_TARGET` in `.env.local` if Django listens on another address. The browser sends a short-lived access JWT in the `Authorization: Bearer` header. The refresh JWT stays in an HttpOnly cookie. The client renews the access token on reload or after an expired-token response. Login, refresh, and logout send a CSRF token.

## Addresses

`/app` is the dashboard, `/app/exercise/<id>` an exercise in the open session, and `/app/recap/<id>` the recap of a closed one. Back, Forward and refresh work, and signing in returns to the address you asked for. The offline demo keeps its state in memory, so a refresh signs it out. `/forgot-password` asks for a reset link and `/reset-password/<uid>/<token>`, the address in the mail, sets the new password; both need the real API. A production server must serve `index.html` for all these paths.

## Test

Install the browser once, then run the checks. CI runs the same commands.

```bash
npx playwright install chromium   # one time only
npm run lint                      # type check
npm test                          # unit tests
npm run test:e2e                  # browser tests: demo on port 3100, stubbed real API on port 3101
```

## Build and preview

```bash
npm run build
npm run preview
```

Vite preview uses the same API proxy as the development server. For production, the backend's Caddy service serves this `dist/` directory and forwards `/api/v1/` to Django on the same HTTPS origin. In the backend's `.env`, set `CODELOOP_FRONTEND_DIST` to the absolute path of `dist/` if the repositories have different parent directories. Add the public hostname to Django's allowed hosts.

## Offline demo

Set `VITE_USE_MOCK=true` in `.env.local` and restart Vite to enable the in-memory simulation and its demo sign-in button.
