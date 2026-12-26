import dotenv from 'dotenv';

dotenv.config();

export const serverConfig = {
  port: Number(process.env.PORT) || 5173,
  host: process.env.HOST || '0.0.0.0',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  neuUrduRealtimeUrl: process.env.NEU_URDU_REALTIME_URL?.trim() || '',
  neuApiKey: process.env.NEU_API_KEY?.trim() || '',
};

export function hasGeminiKey(): boolean {
  return serverConfig.geminiApiKey.length > 0;
}

export function hasNeuVoiceConfig(): boolean {
  return (
    serverConfig.neuUrduRealtimeUrl.length > 0 &&
    serverConfig.neuApiKey.length > 0
  );
}
