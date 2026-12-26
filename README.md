# Marksmith

**Your working. Marked with meaning.**

Marksmith is a mathematics paper-checking and learning application. Students photograph handwritten math solutions or upload images, review the extracted lines, see their working marked step by step like a teacher's notebook, and fix mistakes themselves with a focused Pakistani Urdu tutor backed by deterministic symbolic mathematics verification.

## Features

- **Mobile-first paper scanner:** Camera capture (`facingMode: environment`), gallery upload, desktop drag and drop, local canvas paper-edge detection, perspective crop, 4-corner manual adjustment, 90° rotation, contrast enhancement, and explicit confirmation before analysis.
- **Handwriting extraction with review:** Server-side Google Gemini API (`@google/genai`) structured JSON extraction validated with Zod, returning problem text, ordered steps, bounding boxes, and confidence scores. Ambiguous lines require student review before marking.
- **Deterministic mathematical marking engine:** Symbolic verification via `mathjs` and `nerdamer` covering algebraic simplification, linear equations, basic quadratic equations, rearrangement, and basic differentiation. Enforces the first-error principle, marks dependent follow-through steps, detects division by zero, and flags uncertain expressions as `Needs review`.
- **Teacher-style marked paper:** Original image annotations and ruled notebook paper presentation with green ticks, red wavy underlines, amber review highlights, clickable explanations, and a factual marking receipt (no fabricated exam percentages).
- **Urdu tutor & correction loop:** `UrduTutorProvider` abstraction supporting an explicit-consent gate for NEU's experimental `urdu-realtime-1` voice model plus a working typed Pakistani Urdu tutor fallback (Gemini-assisted when `GEMINI_API_KEY` is configured, deterministic Socratic hints otherwise). Student corrections are always verified by the math engine.
- **Interactive samples:** Built-in working demonstrations requiring no camera, login, or API key.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, KaTeX, Lucide React
- **Backend:** Node.js, Express 5, TypeScript (`tsx`)
- **Math engine:** `mathjs`, `nerdamer`
- **AI & validation:** `@google/genai`, `zod`
- **Testing:** Vitest

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy the environment template:
   ```bash
   cp .env.example .env
   ```
3. Add optional server-side keys to `.env`:
   - `GEMINI_API_KEY` — enables automatic handwriting extraction from photos and Gemini-assisted typed Urdu hints.
   - `GEMINI_MODEL` — optional model override (defaults to `gemini-helium`).
   - `NEU_URDU_REALTIME_URL` and `NEU_API_KEY` — optional placeholders for authorized NEU `urdu-realtime-1` beta voice access.

## Running & Testing

```bash
# Start development server (frontend + API on http://localhost:5173)
npm run dev

# Run TypeScript checks
npm run typecheck

# Run automated tests
npm test

# Build for production
npm run build
```

## Privacy & Known Limitations

- Session history is stored locally in the browser (`localStorage`); no account is required.
- Uploaded images are processed in memory and never persisted to disk by Marksmith.
- Marksmith does not store raw audio. Enabling live NEU `urdu-realtime-1` beta voice requires explicit consent because the free beta may record conversations and its team may review recordings and transcripts under NEU's published terms.
- Public browser SDK/token-handshake details for NEU `urdu-realtime-1` are not publicly documented in this repository; without authorized credentials and handshake specs, live voice honestly reports unavailable and falls back to the typed Urdu tutor.
- Single-page capture is supported in this version. Complex multi-page proofs, trigonometric identities, and hand-drawn diagrams are flagged as `Needs review` rather than guessed.
