# 📚 Confluence RAG Chatbot — Node.js

A production-ready conversational chatbot that answers questions about your Confluence pages using **Retrieval-Augmented Generation (RAG)**.

Built with **Node.js + Express + LangChain + ChromaDB + OpenAI**.

![Architecture](https://img.shields.io/badge/LangChain-LCEL-blue) ![Node](https://img.shields.io/badge/Node.js-18+-green) ![License](https://img.shields.io/badge/license-MIT-gray)

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         INGESTION PIPELINE                       │
│                                                                   │
│  Confluence API  →  ConfluenceLoader  →  Text Splitter           │
│                      (all pages +        (1000 chars,            │
│                       sub-pages)          200 overlap)            │
│                                              ↓                    │
│                                      OpenAI Embeddings            │
│                                      (ada-002)                    │
│                                              ↓                    │
│                                      ChromaDB Vector Store        │
└──────────────────────────────────────────────┬────────────────────┘
                                               │
┌──────────────────────────────────────────────┼────────────────────┐
│                         QUERY PIPELINE       │                    │
│                                              │                    │
│  User Question  →  Retriever (top_k)  ←──────┘                   │
│       ↓                   ↓                                       │
│  Chat History    Retrieved Chunks + Metadata                      │
│       ↓                   ↓                                       │
│       └──── Strict Prompt Template ────┘                          │
│                       ↓                                           │
│              GPT-3.5 Turbo (temp=0.1)                             │
│                       ↓                                           │
│              Grounded Answer + Citations                           │
└───────────────────────────────────────────────────────────────────┘
                        ↓
┌───────────────────────────────────────────────────────────────────┐
│                         WEB UI                                     │
│                                                                    │
│  Express Server → Static HTML/CSS/JS                               │
│  REST API:                                                         │
│    POST /api/chat          — Send message, get RAG answer          │
│    POST /api/session       — Create session                        │
│    POST /api/session/clear — Clear chat history                    │
│    GET  /api/health        — Health check                          │
│                                                                    │
│  Features:                                                         │
│    ✓ Chat-style conversation with memory                           │
│    ✓ Adjustable top_k slider (1–10)                                │
│    ✓ Source citations panel                                        │
│    ✓ Clear Chat button                                             │
│    ✓ Responsive design                                             │
└───────────────────────────────────────────────────────────────────┘
```

---

## Quick Start

### Prerequisites

- **Node.js 18+** (`node --version`)
- **OpenAI API key** ([platform.openai.com/api-keys](https://platform.openai.com/api-keys))
- **Confluence access** (Cloud or Server/Data Center)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your credentials:

```env
# OpenAI
OPENAI_API_KEY=sk-your-key-here

# Confluence Cloud
CONFLUENCE_URL=https://your-domain.atlassian.net/wiki
CONFLUENCE_SPACE_KEY=HR
CONFLUENCE_USERNAME=you@company.com
CONFLUENCE_API_KEY=your-api-token

# OR Confluence Server/DC
# CONFLUENCE_PAT=your-personal-access-token
```

### 3. Ingest Confluence pages

```bash
npm run ingest
```

This loads all pages (including sub-pages) from your space, chunks them, creates embeddings, and stores them in ChromaDB.

### 4. Start the server

```bash
npm start
```

Open **http://localhost:3000** in your browser.

---

## Project Structure

```
confluence-rag-chatbot/
├── config/
│   └── index.js            # Centralized configuration
├── public/
│   └── index.html          # Chat UI (single-file, no build step)
├── src/
│   ├── ingest.js           # Ingestion pipeline (load → chunk → embed → store)
│   ├── rag.js              # RAG engine (retriever + prompt + LLM chain)
│   ├── sessions.js         # In-memory session manager
│   └── server.js           # Express server + API routes
├── .env.example            # Environment variable template
├── package.json
└── README.md
```

---

## Configuration Options

| Variable | Default | Description |
|---|---|---|
| `OPENAI_API_KEY` | *required* | Your OpenAI API key |
| `CONFLUENCE_URL` | *required* | Base URL of your Confluence instance |
| `CONFLUENCE_SPACE_KEY` | *required* | Space key to load (e.g., `HR`, `ENG`) |
| `CONFLUENCE_USERNAME` | — | Email (Cloud auth) |
| `CONFLUENCE_API_KEY` | — | API token (Cloud auth) |
| `CONFLUENCE_PAT` | — | Personal Access Token (Server/DC auth) |
| `CONFLUENCE_MAX_PAGES` | `250` | Max pages to ingest |
| `CHUNK_SIZE` | `1000` | Characters per text chunk |
| `CHUNK_OVERLAP` | `200` | Overlap between chunks |
| `LLM_MODEL` | `gpt-3.5-turbo` | OpenAI chat model |
| `LLM_TEMPERATURE` | `0.1` | LLM temperature (0–1) |
| `DEFAULT_TOP_K` | `4` | Default retrieval depth |
| `PORT` | `3000` | Server port |

---

## API Reference

### `POST /api/chat`

Send a question and get a grounded answer.

**Request:**
```json
{
  "question": "What is the leave policy?",
  "sessionId": "uuid-here",
  "topK": 4
}
```

**Response:**
```json
{
  "sessionId": "uuid-here",
  "answer": "According to the HR policy...",
  "citations": [
    {
      "page_title": "Leave Policy",
      "chunk_id": "chunk_0012",
      "url": "https://...",
      "excerpt": "Employees are entitled to..."
    }
  ],
  "chunksRetrieved": 4,
  "topK": 4
}
```

### `POST /api/session`

Create a new session. Returns `{ sessionId }`.

### `POST /api/session/clear`

Clear chat history. Body: `{ "sessionId": "..." }`.

### `GET /api/health`

Health check. Returns status, model info, active sessions.

---

## Confluence Authentication

### Confluence Cloud (Atlassian)

1. Go to [id.atlassian.com/manage-profile/security/api-tokens](https://id.atlassian.com/manage-profile/security/api-tokens)
2. Create an API token
3. Set:
   - `CONFLUENCE_USERNAME` = your email
   - `CONFLUENCE_API_KEY` = the token

### Confluence Server / Data Center

1. Go to **Profile → Personal Access Tokens**
2. Create a token with read permissions
3. Set: `CONFLUENCE_PAT` = the token

---

## Troubleshooting

### Ingestion fails

| Error | Fix |
|---|---|
| `OPENAI_API_KEY not found` | Add to `.env` or `export OPENAI_API_KEY=sk-...` |
| `No documents loaded` | Verify `CONFLUENCE_SPACE_KEY` and credentials |
| `401 Unauthorized` | Cloud: use email + API token. Server: use PAT |
| `ConnectionError` | Check `CONFLUENCE_URL` (include `/wiki` for Cloud) |

### Server won't start

| Error | Fix |
|---|---|
| `Vector store is empty` | Run `npm run ingest` first |
| `EADDRINUSE` | Port in use. Change `PORT` in `.env` or kill: `lsof -i :3000` |
| Module errors | Delete `node_modules` and `npm install` again |

### Chat issues

| Issue | Fix |
|---|---|
| Always says "I don't know" | Your question may not match the content. Try broader queries. Increase `top_k`. |
| Slow responses | Normal for first query. Subsequent queries use cached embeddings. |
| Rate limit errors | Wait 60s. Consider upgrading OpenAI plan. |

---

## Development

```bash
# Run with auto-restart on file changes
npm run dev

# Re-ingest after adding new Confluence pages
npm run ingest
```

---

## License

MIT
