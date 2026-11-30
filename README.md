# CodeLoop

Adaptive Python tutoring frontend built with React, Vite, and Tailwind CSS.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```

## Backend / Mock Mode

`USE_MOCK` in `src/services/api.js` toggles between the local mock engine and the Django backend (`VITE_API_BASE_URL` in `.env`, defaulting to `http://localhost:8000`).
