import dotenv from "dotenv";
dotenv.config();

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`❌ Missing required env variable: ${name}`);
    console.error(`   Set it in your .env file or export it in your shell.`);
    console.error(`   See .env.example for reference.`);
    process.exit(1);
  }
  return value;
}

function optionalEnv(name, fallback) {
  return process.env[name] || fallback;
}

// ── Determine provider ───────────────────────
// "openai" (default) or "bedrock"
const llmProvider = optionalEnv("LLM_PROVIDER", "openai").toLowerCase();

if (!["openai", "bedrock"].includes(llmProvider)) {
  console.error(`❌ Invalid LLM_PROVIDER: "${llmProvider}". Must be "openai" or "bedrock".`);
  process.exit(1);
}

// ── Build config conditionally ───────────────
const config = {
  llmProvider,
  llmTemperature: parseFloat(optionalEnv("LLM_TEMPERATURE", "0.1")),

  // --- OpenAI (only required if provider=openai) ---
  openaiApiKey: llmProvider === "openai" ? requireEnv("OPENAI_API_KEY") : optionalEnv("OPENAI_API_KEY", ""),
  openaiLlmModel: optionalEnv("OPENAI_LLM_MODEL", optionalEnv("LLM_MODEL", "gpt-3.5-turbo")),
  openaiEmbeddingModel: optionalEnv("OPENAI_EMBEDDING_MODEL", optionalEnv("EMBEDDING_MODEL", "text-embedding-ada-002")),

  // --- AWS Bedrock (only required if provider=bedrock) ---
  awsRegion: optionalEnv("AWS_REGION", "us-east-1"),
  awsAccessKeyId: llmProvider === "bedrock" ? requireEnv("AWS_ACCESS_KEY_ID") : optionalEnv("AWS_ACCESS_KEY_ID", ""),
  awsSecretAccessKey: llmProvider === "bedrock" ? requireEnv("AWS_SECRET_ACCESS_KEY") : optionalEnv("AWS_SECRET_ACCESS_KEY", ""),
  awsSessionToken: optionalEnv("AWS_SESSION_TOKEN", ""),
  bedrockLlmModel: optionalEnv("BEDROCK_LLM_MODEL", "anthropic.claude-3-haiku-20240307-v1:0"),
  bedrockEmbeddingModel: optionalEnv("BEDROCK_EMBEDDING_MODEL", "amazon.titan-embed-text-v2:0"),

  // --- Confluence ---
  confluenceUrl: requireEnv("CONFLUENCE_URL"),
  confluenceSpaceKey: requireEnv("CONFLUENCE_SPACE_KEY"),
  confluenceUsername: optionalEnv("CONFLUENCE_USERNAME", ""),
  confluenceApiKey: optionalEnv("CONFLUENCE_API_KEY", ""),
  confluencePat: optionalEnv("CONFLUENCE_PAT", ""),
  confluenceMaxPages: parseInt(optionalEnv("CONFLUENCE_MAX_PAGES", "250"), 10),

  // --- Chunking ---
  chunkSize: parseInt(optionalEnv("CHUNK_SIZE", "1000"), 10),
  chunkOverlap: parseInt(optionalEnv("CHUNK_OVERLAP", "200"), 10),

  // --- Retrieval ---
  defaultTopK: parseInt(optionalEnv("DEFAULT_TOP_K", "4"), 10),

  // --- Server ---
  port: parseInt(optionalEnv("PORT", "3000"), 10),
};

// ── Validate Confluence auth ─────────────────
if (!config.confluencePat && (!config.confluenceUsername || !config.confluenceApiKey)) {
  console.error("❌ Confluence auth missing. Provide either:");
  console.error("   Cloud:     CONFLUENCE_USERNAME + CONFLUENCE_API_KEY");
  console.error("   Server/DC: CONFLUENCE_PAT");
  process.exit(1);
}

// ── Print provider summary ───────────────────
console.log(`\n⚙  Provider: ${llmProvider.toUpperCase()}`);
if (llmProvider === "bedrock") {
  console.log(`   Region:     ${config.awsRegion}`);
  console.log(`   LLM:        ${config.bedrockLlmModel}`);
  console.log(`   Embeddings: ${config.bedrockEmbeddingModel}`);
} else {
  console.log(`   LLM:        ${config.openaiLlmModel}`);
  console.log(`   Embeddings: ${config.openaiEmbeddingModel}`);
}

export default config;
