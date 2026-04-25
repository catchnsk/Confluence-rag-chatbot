/**
 * providers.js — Factory that returns the correct LLM and Embeddings
 * instances based on config.llmProvider ("openai" or "bedrock").
 *
 * This is the ONLY file that knows about provider-specific classes.
 * Everything else (rag.js, ingest.js) just calls createLLM() / createEmbeddings().
 */

import config from "../config/index.js";

/**
 * Dynamically import and create the LLM instance.
 */
export async function createLLM() {
  const provider = config.llmProvider;

  if (provider === "bedrock") {
    const { ChatBedrockConverse } = await import("@langchain/aws");

    console.log(`   LLM provider: AWS Bedrock`);
    console.log(`   Model:        ${config.bedrockLlmModel}`);
    console.log(`   Region:       ${config.awsRegion}`);

    return new ChatBedrockConverse({
      model: config.bedrockLlmModel,
      region: config.awsRegion,
      temperature: config.llmTemperature,
      maxTokens: 1024,
      credentials: {
        accessKeyId: config.awsAccessKeyId,
        secretAccessKey: config.awsSecretAccessKey,
        ...(config.awsSessionToken && { sessionToken: config.awsSessionToken }),
      },
    });
  }

  // Gateway: OpenAI-compatible endpoint with custom base URL
  if (provider === "gateway") {
    const { ChatOpenAI } = await import("@langchain/openai");

    console.log(`   LLM provider: Custom Gateway`);
    console.log(`   Base URL:     ${config.gatewayBaseUrl}`);
    console.log(`   Model:        ${config.gatewayLlmModel}`);

    return new ChatOpenAI({
      openAIApiKey: config.gatewayApiKey,
      modelName: config.gatewayLlmModel,
      temperature: config.llmTemperature,
      maxTokens: 1024,
      configuration: {
        baseURL: config.gatewayBaseUrl,
      },
    });
  }

  // Default: OpenAI
  const { ChatOpenAI } = await import("@langchain/openai");

  console.log(`   LLM provider: OpenAI`);
  console.log(`   Model:        ${config.openaiLlmModel}`);

  return new ChatOpenAI({
    openAIApiKey: config.openaiApiKey,
    modelName: config.openaiLlmModel,
    temperature: config.llmTemperature,
    maxTokens: 1024,
  });
}

/**
 * Dynamically import and create the Embeddings instance.
 */
export async function createEmbeddings() {
  const provider = config.llmProvider;

  if (provider === "bedrock") {
    const { BedrockEmbeddings } = await import("@langchain/aws");

    console.log(`   Embeddings provider: AWS Bedrock`);
    console.log(`   Model:               ${config.bedrockEmbeddingModel}`);

    return new BedrockEmbeddings({
      model: config.bedrockEmbeddingModel,
      region: config.awsRegion,
      credentials: {
        accessKeyId: config.awsAccessKeyId,
        secretAccessKey: config.awsSecretAccessKey,
        ...(config.awsSessionToken && { sessionToken: config.awsSessionToken }),
      },
    });
  }

  // Gateway: OpenAI-compatible endpoint with custom base URL
  if (provider === "gateway") {
    const { OpenAIEmbeddings } = await import("@langchain/openai");

    console.log(`   Embeddings provider: Custom Gateway`);
    console.log(`   Model:               ${config.gatewayEmbeddingModel}`);

    return new OpenAIEmbeddings({
      openAIApiKey: config.gatewayApiKey,
      modelName: config.gatewayEmbeddingModel,
      configuration: {
        baseURL: config.gatewayBaseUrl,
      },
    });
  }

  // Default: OpenAI
  const { OpenAIEmbeddings } = await import("@langchain/openai");

  console.log(`   Embeddings provider: OpenAI`);
  console.log(`   Model:               ${config.openaiEmbeddingModel}`);

  return new OpenAIEmbeddings({
    openAIApiKey: config.openaiApiKey,
    modelName: config.openaiEmbeddingModel,
  });
}

/**
 * Get a display-friendly provider + model name for the health endpoint.
 */
export function getProviderInfo() {
  if (config.llmProvider === "bedrock") {
    return {
      provider: "aws-bedrock",
      llmModel: config.bedrockLlmModel,
      embeddingModel: config.bedrockEmbeddingModel,
      region: config.awsRegion,
    };
  }
  if (config.llmProvider === "gateway") {
    return {
      provider: "gateway",
      llmModel: config.gatewayLlmModel,
      embeddingModel: config.gatewayEmbeddingModel,
      baseUrl: config.gatewayBaseUrl,
    };
  }
  return {
    provider: "openai",
    llmModel: config.openaiLlmModel,
    embeddingModel: config.openaiEmbeddingModel,
  };
}
