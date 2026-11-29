import { URL } from 'url';
import {
  aiConfig,
  AiProvider,
  generationConfig,
  gradingConfig,
} from './ai.config';

export default () => {
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  let redisConfig: any = { host: 'localhost', port: 6379 };

  try {
    const parsed = new URL(redisUrl);
    redisConfig = {
      host: parsed.hostname,
      port: parseInt(parsed.port || '6379', 10),
      username: parsed.username || undefined,
      password: parsed.password || undefined,
    };
  } catch (error) {
    console.error('Failed to parse REDIS_URL, using default localhost:', error);
  }

  return {
    port: parseInt(process.env.PORT || '5000', 10),
    admin: {
      email: process.env.ADMIN_EMAIL || 'admin@gainday.com',
      password: process.env.ADMIN_PASSWORD || 'adminpassword123',
    },
    credits: {
      // Optional. Without it, revenue is reported in GBP only.
      gbpUsdRate: process.env.GBP_USD_RATE
        ? Number(process.env.GBP_USD_RATE)
        : null,
    },
    database: {
      url:
        process.env.DATABASE_URL ||
        'postgresql://postgres:postgres@localhost:5432/gainday',
    },
    redis: {
      url: redisUrl,
      host: redisConfig.host,
      port: redisConfig.port,
      username: redisConfig.username,
      password: redisConfig.password,
    },
    jwt: {
      secret:
        process.env.JWT_SECRET || 'super-secret-jwt-key-change-in-production',
      expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    },
    auth: {
      admin2fa: {
        cooldownSeconds: parseInt(
          process.env.ADMIN_2FA_RESEND_COOLDOWN_SECONDS || '60',
          10,
        ),
        maxResends: parseInt(process.env.ADMIN_2FA_MAX_RESENDS || '5', 10),
        ttlMinutes: parseInt(
          process.env.ADMIN_2FA_EXPIRATION_MINUTES || '10',
          10,
        ),
      },
      emailVerification: {
        cooldownSeconds: parseInt(
          process.env.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS || '60',
          10,
        ),
        maxResends: parseInt(
          process.env.EMAIL_VERIFICATION_MAX_RESENDS || '5',
          10,
        ),
        ttlHours: parseInt(
          process.env.EMAIL_VERIFICATION_TTL_HOURS || '24',
          10,
        ),
      },
      passwordReset: {
        cooldownSeconds: parseInt(
          process.env.PASSWORD_RESET_RESEND_COOLDOWN_SECONDS || '60',
          10,
        ),
        maxRequests: parseInt(
          process.env.PASSWORD_RESET_MAX_REQUESTS || '5',
          10,
        ),
        ttlMinutes: parseInt(
          process.env.PASSWORD_RESET_TTL_MINUTES || '60',
          10,
        ),
      },
    },
    email: {
      brevoApiKey: process.env.BREVO_API_KEY || '',
      fromEmail: process.env.EMAIL_FROM || 'noreply@gainday.com',
      fromName: process.env.EMAIL_FROM_NAME || 'Gainday',
      appUrl: process.env.APP_URL || 'http://localhost:3000',
      supportEmail: process.env.SUPPORT_EMAIL || 'support@gainday.com',
    },
    stripe: {
      mode: process.env.NODE_ENV === 'production' ? 'live' : 'test',
      secretKey:
        process.env.NODE_ENV === 'production'
          ? process.env.STRIPE_PROD_SECRET_KEY ||
            process.env.STRIPE_SECRET_KEY ||
            ''
          : process.env.STRIPE_TEST_SECRET_KEY ||
            process.env.STRIPE_SECRET_KEY ||
            '',
      webhookSecret:
        process.env.NODE_ENV === 'production'
          ? process.env.STRIPE_PROD_WEBHOOK_SECRET ||
            process.env.STRIPE_WEBHOOK_SECRET ||
            ''
          : process.env.STRIPE_TEST_WEBHOOK_SECRET ||
            process.env.STRIPE_WEBHOOK_SECRET ||
            '',
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
    },
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5000',
    ai: {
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
    },
    generation: generationConfig,
    grading: gradingConfig,
  };
};
