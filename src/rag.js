/**
 * rag.js — RAG engine: retrieval, prompt template, and LLM chain.
 *
 * Uses modern LangChain LCEL patterns (RunnableSequence).
 * Strict grounding: answers ONLY from retrieved context.
 *
 * Supports both OpenAI and AWS Bedrock via the providers factory.
 */

import { Chroma } from "@langchain/community/vectorstores/chroma";
import {
  ChatPromptTemplate,
  SystemMessagePromptTemplate,
  HumanMessagePromptTemplate,
} from "@langchain/core/prompts";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { RunnableSequence, RunnablePassthrough } from "@langchain/core/runnables";
import config from "../config/index.js";
import { createLLM, createEmbeddings, getProviderInfo } from "./providers.js";

const COLLECTION_NAME = "confluence_rag";

// ────────────────────────────────────────────
// Strict system prompt
// ────────────────────────────────────────────
const SYSTEM_TEMPLATE = `You are a helpful, accurate, and concise assistant that answers questions ONLY based on the provided Confluence page context.

## STRICT RULES:
1. **ONLY answer from the provided context.** Do NOT use any prior knowledge or make assumptions.
2. **If the answer is not in the context, say exactly:** "I don't know based on the provided document."
3. **Always cite your sources** using the page title and chunk ID from the metadata.
4. **Keep answers concise** — aim for 2-5 sentences unless a detailed answer is clearly needed.
5. **Be compliance-friendly** — do not speculate, do not provide personal opinions.
6. **Format citations** at the end of your answer like:
   📖 Sources:
   - [Page Title] (Chunk: chunk_XXXX)

## CONTEXT FROM CONFLUENCE PAGES:
{context}

## CONVERSATION HISTORY:
{chat_history}`;

// ────────────────────────────────────────────
// RAG Engine class
// ────────────────────────────────────────────
class RAGEngine {
  constructor() {
    this.llm = null;
    this.embeddings = null;
    this.vectorstore = null;
    this.ready = false;
  }

  async initialize() {
    console.log("🔄 Initializing RAG engine...");

    // LLM — created by provider factory (OpenAI or Bedrock)
    this.llm = await createLLM();

    // Embeddings — created by provider factory (OpenAI or Bedrock)
    this.embeddings = await createEmbeddings();

    // Connect to existing ChromaDB collection
    this.vectorstore = await Chroma.fromExistingCollection(this.embeddings, {
      collectionName: COLLECTION_NAME,
    });

    // Verify
    const test = await this.vectorstore.similaritySearch("test", 1);
    if (test.length === 0) {
      throw new Error(
        "Vector store is empty. Run 'npm run ingest' first to load Confluence pages."
      );
    }

    const info = getProviderInfo();
    this.ready = true;
    console.log("   ✅ RAG engine ready");
    console.log(`      Provider: ${info.provider}`);
    console.log(`      LLM: ${info.llmModel} (temp=${config.llmTemperature})`);
    console.log(`      Embeddings: ${info.embeddingModel}`);
    console.log(`      Vector store: ${COLLECTION_NAME}`);
  }

  /**
   * Format retrieved docs into context string with metadata.
   */
  _formatDocs(docs) {
    if (!docs || docs.length === 0) return "No relevant documents found.";

    return docs
      .map((doc, i) => {
        const title = doc.metadata?.page_title || "Unknown Page";
        const chunkId = doc.metadata?.chunk_id || `chunk_${i}`;
        const url = doc.metadata?.source || "";
        let header = `--- Source ${i + 1}: [${title}] (Chunk: ${chunkId}) ---`;
        if (url) header += `\nURL: ${url}`;
        return `${header}\n${doc.pageContent}\n`;
      })
      .join("\n");
  }

  /**
   * Format chat history for the prompt.
   */
  _formatHistory(history) {
    if (!history || history.length === 0) return "No previous conversation.";

    // Keep last 5 exchanges to manage context window
    return history
      .slice(-5)
      .map((h) => `Human: ${h.human}\nAssistant: ${h.ai}`)
      .join("\n");
  }

  /**
   * Extract source citations from retrieved docs.
   */
  _extractCitations(docs) {
    const seen = new Set();
    const citations = [];

    for (const doc of docs) {
      const title = doc.metadata?.page_title || "Unknown";
      const chunkId = doc.metadata?.chunk_id || "N/A";
      const url = doc.metadata?.source || "";
      const excerpt = (doc.pageContent || "")
        .substring(0, 120)
        .replace(/\n/g, " ")
        .trim();

      const key = `${title}_${chunkId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      citations.push({
        page_title: title,
        chunk_id: chunkId,
        url,
        excerpt: excerpt + "...",
      });
    }

    return citations;
  }

  /**
   * Query the RAG pipeline.
   *
   * @param {string} question - User's question
   * @param {Array} chatHistory - Array of {human, ai} objects
   * @param {number} topK - Number of chunks to retrieve
   * @returns {Object} { answer, citations, chunksRetrieved }
   */
  async query(question, chatHistory = [], topK = config.defaultTopK) {
    if (!this.ready) {
      throw new Error("RAG engine not initialized. Call initialize() first.");
    }

    if (!question || !question.trim()) {
      return {
        answer: "Please enter a question.",
        citations: [],
        chunksRetrieved: 0,
      };
    }

    try {
      // 1. Retrieve relevant chunks
      const retriever = this.vectorstore.asRetriever({ k: topK });
      const retrievedDocs = await retriever.invoke(question);

      if (!retrievedDocs || retrievedDocs.length === 0) {
        return {
          answer:
            "I don't know based on the provided document. No relevant content was found in the Confluence pages for your query.",
          citations: [],
          chunksRetrieved: 0,
        };
      }

      // 2. Build prompt
      const prompt = ChatPromptTemplate.fromMessages([
        SystemMessagePromptTemplate.fromTemplate(SYSTEM_TEMPLATE),
        HumanMessagePromptTemplate.fromTemplate("{question}"),
      ]);

      // 3. Build LCEL chain
      const chain = RunnableSequence.from([
        {
          context: () => this._formatDocs(retrievedDocs),
          chat_history: () => this._formatHistory(chatHistory),
          question: (input) => input.question,
        },
        prompt,
        this.llm,
        new StringOutputParser(),
      ]);

      // 4. Invoke
      const answer = await chain.invoke({ question });

      // 5. Extract citations
      const citations = this._extractCitations(retrievedDocs);

      return {
        answer,
        citations,
        chunksRetrieved: retrievedDocs.length,
      };
    } catch (err) {
      const msg = err.message || String(err);

      if (msg.includes("rate_limit") || msg.includes("429") || msg.includes("ThrottlingException")) {
        return {
          answer:
            "⚠️ Rate limit reached. Please wait a moment and try again.",
          citations: [],
          chunksRetrieved: 0,
        };
      }
      if (msg.includes("authentication") || msg.includes("401") ||
          msg.includes("UnrecognizedClientException") || msg.includes("InvalidSignatureException") ||
          msg.includes("AccessDeniedException")) {
        return {
          answer: "❌ API authentication error. Check your API key / AWS credentials.",
          citations: [],
          chunksRetrieved: 0,
        };
      }
      if (msg.includes("ModelNotReadyException") || msg.includes("model") && msg.includes("not found")) {
        return {
          answer: "❌ The configured model is not available. Check your BEDROCK_LLM_MODEL or OPENAI_LLM_MODEL setting.",
          citations: [],
          chunksRetrieved: 0,
        };
      }

      throw err;
    }
  }
}

// Singleton
const ragEngine = new RAGEngine();
export default ragEngine;
