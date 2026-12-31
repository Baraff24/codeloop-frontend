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

## Build and preview

```bash
npm run lint
npm run build
npm run preview
```

Vite preview uses the same API proxy as the development server. For production, the backend's Caddy service serves this `dist/` directory and forwards `/api/v1/` to Django on the same HTTPS origin. In the backend's `.env`, set `CODELOOP_FRONTEND_DIST` to the absolute path of `dist/` if the repositories have different parent directories. Add the public hostname to Django's allowed hosts.

## Development simulator

Set `VITE_USE_MOCK=true` in `.env.local` and restart Vite to enable the in-memory simulation and its demo sign-in button. The account menu contains demo timing controls.

## Practice UI and level consent

The Tailwind theme covers authentication, practice, the library and progress. Select a catalogue entry to start at that exercise's level or start an untargeted session using the profile level. The server grades every real attempt. Use the letter keys and Enter on quizzes, or type in the gap and press Enter on guided completions. A learner may decline a level suggestion without losing earned XP.

Run npm test for API and simulator checks. Run npm run build for a production bundle. The simulator is excluded from production even if a development env file enables it.

The test fixture in src/services/catalog.demo.json comes from a seeded Django database via python app/manage.py export_demo. Regenerate it only from the public demo seed, never from learner records. Use the matching backend branch and its migrations before switching off the simulator.

## Vercel deployment

The Vercel project tracks the `main` branch for production deployments. Check the Vercel Deployments dashboard after pushing to confirm that the commit was built.
