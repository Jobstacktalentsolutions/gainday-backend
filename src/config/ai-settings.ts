import { aiConfig, AiProvider } from './ai.config';

/**
 * Resolved `ai` config section (provider keys, OpenRouter attribution). Shared by the app
 * (configuration.ts) and standalone scripts, so every entry point sends the same OpenRouter
 * app name instead of falling back to the library default.
 */
export function buildAiSettings() {
  return {
    ...aiConfig,
    provider: (process.env.AI_PROVIDER || aiConfig.provider) as AiProvider,
    gemini: {
      ...aiConfig.gemini,
      apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
    },
    groq: {
      ...aiConfig.groq,
      apiKey: process.env.GROQ_API_KEY || '',
    },
    fireworks: {
      ...aiConfig.fireworks,
      apiKey: process.env.FIREWORKS_API_KEY || '',
    },
    openrouter: {
      ...aiConfig.openrouter,
      apiKey: process.env.OPENROUTER_API_KEY || '',
      siteUrl: process.env.APP_URL || 'http://localhost:3000',
      siteName: process.env.OPENROUTER_SITE_NAME || 'Gainday',
    },
  };
}
