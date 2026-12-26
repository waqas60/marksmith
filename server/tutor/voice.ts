import { GoogleGenAI } from '@google/genai';
import { hasGeminiKey, serverConfig } from '../env.js';

export interface SynthesizedSpeech {
  audioBase64: string;
  mimeType: string;
}

const TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] as const;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('TTS timed out')), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

/**
 * Converts inline math symbols/LaTeX into speakable words so Urdu and English
 * TTS sounds like a real teacher instead of reading punctuation out loud.
 */
export function prepareSpeechText(raw: string, language: 'urdu' | 'english'): string {
  const isUrdu = language === 'urdu';
  let s = raw.trim();
  s = s.replace(/\$/g, '');
  s = s.replace(/\\int/g, isUrdu ? ' integral ' : ' the integral of ');
  s = s.replace(/∫/g, isUrdu ? ' integral ' : ' the integral of ');
  s = s.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, isUrdu ? ' $1 over $2 ' : ' $1 over $2 ');
  s = s.replace(/\\cdot/g, ' times ');
  s = s.replace(/\\times|×/g, ' times ');
  s = s.replace(/\\div|÷/g, ' divided by ');
  s = s.replace(/\\sqrt\{([^}]+)\}/g, ' square root of $1 ');
  s = s.replace(/√/g, ' square root of ');
  s = s.replace(/\\pm|±/g, ' plus or minus ');
  s = s.replace(/\\left|\\right/g, '');
  s = s.replace(/e\^\{?-([0-9a-zA-Z]+)\}?/g, 'e to the power minus $1');
  s = s.replace(/e\^\{?([0-9a-zA-Z]+)\}?/g, 'e to the power $1');
  s = s.replace(/([a-zA-Z])\^2\b/g, '$1 squared');
  s = s.replace(/([a-zA-Z])\^3\b/g, '$1 cubed');
  s = s.replace(/\^\{([^}]+)\}/g, ' to the power $1');
  s = s.replace(/\^(-?[0-9a-zA-Z]+)/g, ' to the power $1');
  s = s.replace(/²/g, ' squared');
  s = s.replace(/³/g, ' cubed');
  s = s.replace(/ˣ/g, ' to the power x');
  s = s.replace(/−/g, ' minus ');
  s = s.replace(/\s-\s/g, ' minus ');
  s = s.replace(/\s*\+\s*/g, ' plus ');
  s = s.replace(/\s*=\s*/g, isUrdu ? ' barabar ' : ' equals ');
  s = s.replace(/\\[a-zA-Z]+/g, ' ');
  s = s.replace(/[{}]/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s.slice(0, 600);
}

/**
 * Generates warm teacher speech audio via Gemini 3.8 TTS (v1beta).
 * Falls back silently between TTS models; never exposes model or key details.
 */
export async function synthesizeTutorSpeech(
  text: string,
  language: 'urdu' | 'english'
): Promise<SynthesizedSpeech> {
  if (!hasGeminiKey()) {
    throw new Error('VOICE_UNAVAILABLE');
  }

  const speakable = prepareSpeechText(text, language);
  if (!speakable) {
    throw new Error('EMPTY_TEXT');
  }

  const ai = new GoogleGenAI({
    apiKey: serverConfig.geminiApiKey,
    httpOptions: { apiVersion: 'v1beta' },
  });

  const style =
    language === 'urdu'
      ? 'warm, friendly, patient Pakistani teacher speaking natural Urdu'
      : 'warm, friendly, patient teacher speaking clear, encouraging English';

  let lastErr: unknown = null;

  for (const model of TTS_MODELS) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model,
          input: [
            {
              type: 'user_input',
              content: [
                {
                  type: 'text',
                  text: speakable,
                  annotations: [{ type: 'speech_metadata', style }],
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice: 'Kore' }],
          },
        } as never),
        22_000
      );

      const audio = (
        interaction as { output_audio?: { data?: string; mime_type?: string } }
      ).output_audio;

      if (audio?.data) {
        return {
          audioBase64: audio.data,
          mimeType: audio.mime_type || 'audio/wav',
        };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('VOICE_UNAVAILABLE');
}
