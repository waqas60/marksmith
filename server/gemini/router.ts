import { GoogleGenAI } from '@google/genai';
import { hasGeminiKey, serverConfig } from '../env.js';

export interface ModelCallOptions {
  systemInstruction?: string;
  input: unknown;
  responseFormat?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
  timeoutMs?: number;
}

/**
 * Silent multi-model fallback chain (backend only — never exposed to the UI).
 * Starts with the configured fast model and automatically tries backups if a
 * model fails, times out, or returns an empty response.
 */
function getFallbackModels(): string[] {
  const configured = serverConfig.geminiModel || 'gemini-3.5-flash-lite';
  const pool = [
    configured,
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-helium',
  ];
  return Array.from(new Set(pool));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Request timed out')), ms);
    promise
      .then((v) => {
        clearTimeout(timer);
        resolve(v);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export async function runGeminiWithFallback(options: ModelCallOptions): Promise<string> {
  if (!hasGeminiKey()) {
    throw new Error('GEMINI_NOT_CONFIGURED');
  }

  const ai = new GoogleGenAI({ apiKey: serverConfig.geminiApiKey });
  const models = getFallbackModels();
  const timeoutMs = options.timeoutMs ?? 28_000;
  let lastError: unknown = null;

  for (const model of models) {
    try {
      const payload: Record<string, unknown> = {
        model,
        input: options.input,
        store: false,
      };
      if (options.systemInstruction) payload.system_instruction = options.systemInstruction;
      if (options.responseFormat) payload.response_format = options.responseFormat;

      const interaction = await withTimeout(
        ai.interactions.create(payload as never),
        timeoutMs
      );
      const text = (interaction as { output_text?: string }).output_text?.trim() || '';
      if (text) return text;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All configured models failed.');
}
