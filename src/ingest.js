/**
 * ingest.js — Load Confluence pages, chunk, embed, and store in ChromaDB.
 *
 * Run:  npm run ingest
 *
 * This script:
 *   1. Connects to Confluence and loads all pages (including sub-pages)
 *   2. Splits documents into semantically coherent chunks
 *   3. Creates embeddings (OpenAI or AWS Bedrock — based on LLM_PROVIDER)
 *   4. Stores vectors in a persistent ChromaDB collection
 */

import { ConfluenceLoader } from "@langchain/community/document_loaders/web/confluence";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { Chroma } from "@langchain/community/vectorstores/chroma";
import config from "../config/index.js";
import { createEmbeddings } from "./providers.js";

const COLLECTION_NAME = "confluence_rag";

// ────────────────────────────────────────────
// 1. Load Confluence pages
// ────────────────────────────────────────────
async function loadConfluencePages() {
  console.log("\n📄 Loading Confluence pages...");
  console.log(`   URL:   ${config.confluenceUrl}`);
  console.log(`   Space: ${config.confluenceSpaceKey}`);
  console.log(`   Max:   ${config.confluenceMaxPages} pages\n`);

  const loaderOptions = {
    baseUrl: config.confluenceUrl,
    spaceKey: config.confluenceSpaceKey,
    limit: config.confluenceMaxPages,
  };

  // Auth: Cloud (username + API token) vs Server (PAT)
  if (config.confluencePat) {
    loaderOptions.personalAccessToken = config.confluencePat;
    console.log("   Auth: Personal Access Token (Server/DC)");
  } else {
    loaderOptions.username = config.confluenceUsername;
    loaderOptions.accessToken = config.confluenceApiKey;
    console.log("   Auth: Username + API Token (Cloud)");
  }

  const loader = new ConfluenceLoader(loaderOptions);
  const docs = await loader.load();

  if (!docs || docs.length === 0) {
    throw new Error(
      `No documents loaded from space "${config.confluenceSpaceKey}". ` +
        `Check your space key and credentials.`
    );
  }

  // Enrich metadata
  docs.forEach((doc, i) => {
    doc.metadata.page_title =
      doc.metadata.title || doc.metadata.source || `Page ${i + 1}`;
    doc.metadata.source_type = "confluence";
  });

  console.log(`\n   ✅ Loaded ${docs.length} pages`);
  docs.slice(0, 15).forEach((d, i) => {
    const title = d.metadata.page_title;
    const chars = d.pageContent.length;
    console.log(`      ${String(i + 1).padStart(3)}. ${title} (${chars.toLocaleString()} chars)`);
  });
  if (docs.length > 15) console.log(`      ... and ${docs.length - 15} more`);

  return docs;
}

// ────────────────────────────────────────────
// 2. Chunk documents
// ────────────────────────────────────────────
function chunkDocuments(docs) {
  console.log("\n✂️  Splitting documents into chunks...");
  console.log(`   chunk_size:    ${config.chunkSize}`);
  console.log(`   chunk_overlap: ${config.chunkOverlap}`);

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: config.chunkSize,
    chunkOverlap: config.chunkOverlap,
    separators: ["\n\n", "\n", ". ", ", ", " ", ""],
  });

  const validDocs = docs.filter(
    (d) => d.pageContent && d.pageContent.trim().length > 50
  );
  console.log(`   Valid docs: ${validDocs.length} / ${docs.length}`);

  const chunks = splitter.splitDocuments(validDocs);

  // Add chunk-level metadata
  chunks.forEach((chunk, i) => {
    chunk.metadata.chunk_id = `chunk_${String(i).padStart(4, "0")}`;
    chunk.metadata.chunk_char_count = chunk.pageContent.length;
  });

  const lengths = chunks.map((c) => c.pageContent.length);
  console.log(`\n   ✅ Created ${chunks.length} chunks`);
  console.log(`      Min: ${Math.min(...lengths)} chars`);
  console.log(`      Max: ${Math.max(...lengths)} chars`);
  console.log(
    `      Avg: ${Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)} chars`
  );

  return chunks;
}

// ────────────────────────────────────────────
// 3. Embed + store in ChromaDB
// ────────────────────────────────────────────
async function buildVectorStore(chunks) {
  console.log("\n🧠 Creating embeddings and building vector store...");
  console.log(`   Provider:   ${config.llmProvider}`);
  console.log(`   Chunks:     ${chunks.length}`);
  console.log(`   Collection: ${COLLECTION_NAME}`);

  // Use provider factory — returns OpenAI or Bedrock embeddings
  const embeddings = await createEmbeddings();

  const vectorstore = await Chroma.fromDocuments(chunks, embeddings, {
    collectionName: COLLECTION_NAME,
    collectionMetadata: { "hnsw:space": "cosine" },
  });

  // Verify
  const testResults = await vectorstore.similaritySearch("test", 1);
  console.log(`\n   ✅ Vector store created (${chunks.length} vectors)`);
  console.log(`   🧪 Test retrieval: ${testResults.length > 0 ? "OK" : "EMPTY"}`);

  return vectorstore;
}

// ────────────────────────────────────────────
// Main
// ────────────────────────────────────────────
async function main() {
  console.log("═".repeat(60));
  console.log("  Confluence RAG Chatbot — Ingestion Pipeline");
  console.log("═".repeat(60));

  try {
    const docs = await loadConfluencePages();
    const chunks = chunkDocuments(docs);
    await buildVectorStore(chunks);

    console.log("\n" + "═".repeat(60));
    console.log("  ✅ Ingestion complete! You can now run: npm start");
    console.log("═".repeat(60) + "\n");
  } catch (err) {
    console.error("\n❌ Ingestion failed:", err.message);
    console.error("\nTroubleshooting:");
    console.error("  - Check your .env file (see .env.example)");
    console.error("  - Verify Confluence URL and credentials");
    console.error("  - Ensure your API key is valid");
    process.exit(1);
  }
}

main();
