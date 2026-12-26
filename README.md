# Marksmith

<p align="left">
  <img src="public/marksmith-logo.jpg" alt="Marksmith logo" width="84" />
</p>

**Good answers deserve more than a score.**

Marksmith is an academic marking studio for students from school through master's degree. Students configure their academic level, subject, and assessment format, capture multi-page handwritten work, inspect and confirm extracted content alongside the marking rubric, receive evidence-linked annotations, and revise their work with a focused Urdu or English tutor.

## Supported Academic Levels

- **School** (Grades 6–10 / O-Level / Matriculation) — foundational concepts, definitions, clear basic steps.
- **College / Intermediate** (FSc / A-Level / Higher Secondary) — structured answers, multi-step numerical work, derivations, SI units.
- **Undergraduate** (BS / BSc / BE / BA) — rigorous derivations, proofs, algorithms, edge cases, complexity, lab reasoning.
- **Master's / Postgraduate** (MS / MPhil / MSc) — methodological justification, explicit assumptions, critical evaluation, limitations, and calibrated conclusions.

## Supported Subjects

| Domain Mode | Subjects |
| --- | --- |
| **Hybrid deterministic + rubric** | Mathematics, Physics, Chemistry, Electrical Engineering, Mechanical Engineering, Statistics, Economics |
| **Rubric & evidence based** | Biology, Computer Science, English, Pakistan Studies, Islamiat, History, Other Subjects |

## Supported Assessment Types

Mathematical solution · Numerical problem · Conceptual explanation · Short answer · Long written answer · Proof / derivation · Programming / pseudocode · Technical report · Analytical / critical answer · Laboratory report.

## Core Features

- **Multi-page capture studio:** Capture with rear camera (`facingMode: environment`), upload multiple images, drag-and-drop, reorder, replace, remove, rotate 90°, enhance contrast, and manually adjust 4-corner perspective crops per page.
- **Transcription & rubric review:** Page-by-page extraction via Google Gemini (`@google/genai`) validated with Zod. Students review and edit extracted lines, paragraphs, equations, or code and inspect either their **instructor-supplied official rubric** or a clearly labeled **AI-generated proposed framework** before marking.
- **Evidence-based evaluation engine:** Uses deterministic symbolic checking (`mathjs` / `nerdamer`) for supported algebraic and differentiation steps, never overrides verified math with LLM guesses, distinguishes **Verified check** vs **AI suggestion** vs **Rubric check** vs **Cannot verify reliably**, and refuses to invent citations or exam percentages.
- **Three-part marking workspace:** Original multi-page paper with annotations (Main) · selected finding, verbatim evidence quote, and rubric checklist (Context) · Urdu/English tutor and revision loop (Learning).
- **Bilingual Urdu & English tutor:** `UrduTutorProvider` abstraction with explicit consent gating for NEU's experimental `urdu-realtime-1` beta voice model and working typed Pakistani Urdu / Academic English fallbacks.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, KaTeX, Lucide React
- **Backend:** Node.js, Express 5, TypeScript (`tsx`)
- **Symbolic Math:** `mathjs`, `nerdamer`
- **AI & Validation:** `@google/genai`, `zod`
- **Testing:** Vitest

## Local Setup

```bash
npm install
cp .env.example .env
```

Optional server-side variables in `.env`:

- `GEMINI_API_KEY` — enables automatic multi-page handwriting OCR, Gemini-assisted rubric analysis, and Gemini-assisted Urdu/English tutoring.
- `GEMINI_MODEL` — optional model override (defaults to `gemini-helium`).
- `NEU_URDU_REALTIME_URL` and `NEU_API_KEY` — placeholders for authorized NEU `urdu-realtime-1` beta voice access.

## Running & Testing

```bash
npm run dev        # Runs frontend + API on http://localhost:5173
npm run typecheck  # Type-checks client and server
npm test           # Runs Vitest suite
npm run build      # Builds production frontend and server
```

## Privacy & Known Limitations

- Submission history is stored locally in the browser (`localStorage`); no account is required and images are processed in memory without server-side disk persistence.
- Marksmith does not store raw audio. Enabling live NEU `urdu-realtime-1` beta voice requires explicit consent because the free beta may record and review conversations under NEU's published terms.
- Public browser SDK/token-handshake specifications for NEU `urdu-realtime-1` are not included here; without authorized access, live voice honestly reports unavailable and falls back to typed Urdu or English tutoring.
- Deterministic symbolic verification covers algebraic simplification, linear equations, basic quadratics, rearrangement, and basic differentiation. Integration, advanced proofs, hand-drawn diagrams, and compiled code execution are marked `Cannot verify reliably` / `Needs review` rather than guessed.
- Marksmith does not claim plagiarism or originality detection and never fabricates citations or official exam scores.
