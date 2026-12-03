# Real-time AI Agent

A workbench for real-time AI agents: each agent chats, streams its thinking, and drives a real headless Chromium session with a live screencast preview.

## Stack
- Next.js 16 (App Router) + React 19 + Tailwind 4
- Postgres + Drizzle ORM (agents, messages, settings)
- playwright-core for the browser worker
- Exa for web search, any OpenAI-compatible LLM endpoint

## Local
```bash
npm install
cp .env.example .env   # set DATABASE_URL
npx drizzle-kit push
npm run dev
```

## Deploy
Deployed on Vercel. Set `DATABASE_URL` in the project env. LLM and Exa keys can be set at runtime from the in-app Settings dialog (stored in Postgres) or via env: `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `EXA_API_KEY`.
