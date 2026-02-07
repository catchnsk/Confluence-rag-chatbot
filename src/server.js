/**
 * server.js — Express server with REST API for the RAG chatbot.
 *
 * Routes:
 *   GET  /                   → Serves the chat UI
 *   POST /api/chat           → Send a message, get RAG answer
 *   POST /api/session        → Create a new session
 *   POST /api/session/clear  → Clear session history
 *   GET  /api/health         → Health check
 */

import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import config from "../config/index.js";
import ragEngine from "./rag.js";
import sessionManager from "./sessions.js";
import { getProviderInfo } from "./providers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// ── Middleware ────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));

// ── Health check ─────────────────────────────
app.get("/api/health", (req, res) => {
  const info = getProviderInfo();
  res.json({
    status: "ok",
    ragReady: ragEngine.ready,
    activeSessions: sessionManager.count,
    provider: info.provider,
    llmModel: info.llmModel,
    embeddingModel: info.embeddingModel,
    timestamp: new Date().toISOString(),
  });
});

// ── Create session ───────────────────────────
app.post("/api/session", (req, res) => {
  const sessionId = sessionManager.create();
  res.json({ sessionId });
});

// ── Clear session ────────────────────────────
app.post("/api/session/clear", (req, res) => {
  const { sessionId } = req.body;
  if (!sessionId) {
    return res.status(400).json({ error: "sessionId is required" });
  }
  sessionManager.clear(sessionId);
  res.json({ success: true, message: "Chat history cleared." });
});

// ── Chat endpoint ────────────────────────────
app.post("/api/chat", async (req, res) => {
  const { question, sessionId, topK } = req.body;

  if (!question || !question.trim()) {
    return res.status(400).json({ error: "question is required" });
  }

  if (!ragEngine.ready) {
    return res.status(503).json({
      error: "RAG engine not ready. Run 'npm run ingest' first.",
    });
  }

  try {
    // Get/create session
    const sid = sessionId || sessionManager.create();
    const history = sessionManager.getHistory(sid);
    const k = Math.min(Math.max(parseInt(topK, 10) || config.defaultTopK, 1), 10);

    // Query RAG
    const result = await ragEngine.query(question, history, k);

    // Save to history
    sessionManager.addExchange(sid, question, result.answer);

    res.json({
      sessionId: sid,
      answer: result.answer,
      citations: result.citations,
      chunksRetrieved: result.chunksRetrieved,
      topK: k,
    });
  } catch (err) {
    console.error("❌ Chat error:", err.message);
    res.status(500).json({
      error: "An error occurred processing your question.",
      details: err.message,
    });
  }
});

// ── Serve UI for all other routes ────────────
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

// ── Start server ─────────────────────────────
async function start() {
  console.log("═".repeat(60));
  console.log("  Confluence RAG Chatbot — Server");
  console.log("═".repeat(60));

  try {
    await ragEngine.initialize();
  } catch (err) {
    console.error("\n❌ Failed to initialize RAG engine:", err.message);
    console.error("   Have you run 'npm run ingest' yet?\n");
    process.exit(1);
  }

  app.listen(config.port, () => {
    console.log(`\n🚀 Server running at http://localhost:${config.port}`);
    console.log(`   API:  http://localhost:${config.port}/api/health`);
    console.log(`   Chat: http://localhost:${config.port}\n`);
  });
}

start();
