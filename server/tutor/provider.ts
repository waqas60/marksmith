import { hasGeminiKey, hasNeuVoiceConfig } from '../env.js';
import { runGeminiWithFallback } from '../gemini/router.js';
import type { AcademicLevelId } from '../academic/catalog.js';

export interface TutorContext {
  problemText: string;
  verifiedSteps: string[];
  incorrectStep: string;
  mathematicalRule: string;
  correctionDirection: string;
  errorType?: string;
  language?: 'urdu' | 'english';
  academicLevel?: AcademicLevelId;
  subjectLabel?: string;
}

export interface TutorSessionResult {
  sessionId: string;
  provider: 'neu-urdu-realtime-1' | 'gemini-tutor-text' | 'builtin-tutor-text';
  mode: 'voice' | 'text';
  language: 'urdu' | 'english';
  status: 'ready' | 'unavailable' | 'consent_required';
  voiceAvailable: boolean;
  message: string;
  openingPrompt: string;
  openingPromptUrdu: string;
  disclosure: string;
  unavailableReason?: string;
}

export interface TutorHintResult {
  provider: 'gemini-tutor-text' | 'builtin-tutor-text';
  language: 'urdu' | 'english';
  reply: string;
  replyUrdu: string;
  nextQuestion: string;
  nextQuestionUrdu: string;
  remindsNoFinalAnswer: boolean;
}

export interface UrduTutorProvider {
  readonly id: string;
  isConfigured(): boolean;
  startSession(context: TutorContext, consentAccepted: boolean, requestedMode: 'voice' | 'text'): Promise<TutorSessionResult>;
  generateHint(
    context: TutorContext,
    studentMessage: string,
    turnNumber: number,
    history?: Array<{ role: 'tutor' | 'student'; text: string }>
  ): Promise<TutorHintResult>;
}

export const NEU_RECORDING_DISCLOSURE =
  'Live voice uses NEU’s beta service, which may record conversations under its terms. Marksmith never stores raw audio.';

function buildOpeningPrompt(ctx: TutorContext): string {
  const lang = ctx.language || 'urdu';
  if (lang === 'english') {
    return `${ctx.correctionDirection || `Let’s look at "${ctx.incorrectStep}" together.`} What do you think the first small change should be?`;
  }
  return `Chalo "${ctx.incorrectStep}" ko mil kar dekhte hain. ${ctx.correctionDirection || ''} Pehla chhota step kya hoga?`.trim();
}

export class RuleBasedUrduTutorProvider implements UrduTutorProvider {
  readonly id = 'builtin-tutor-text';

  isConfigured(): boolean {
    return true;
  }

  async startSession(context: TutorContext, _consentAccepted: boolean, _requestedMode: 'voice' | 'text'): Promise<TutorSessionResult> {
    const language = context.language || 'urdu';
    const opening = buildOpeningPrompt(context);
    return {
      sessionId: `local-${Date.now()}`,
      provider: 'builtin-tutor-text',
      mode: 'text',
      language,
      status: 'ready',
      voiceAvailable: false,
      message: '',
      openingPrompt: opening,
      openingPromptUrdu: opening,
      disclosure: NEU_RECORDING_DISCLOSURE,
    };
  }

  async generateHint(context: TutorContext, studentMessage: string, turnNumber: number): Promise<TutorHintResult> {
    const language = context.language || 'urdu';
    const msg = studentMessage.toLowerCase();

    if (language === 'english') {
      if (/(answer|solution|give me|tell me)/i.test(msg)) {
        const reply = 'Let’s work through it one small step at a time instead of jumping to the answer.';
        const next = context.correctionDirection || 'What should you try first?';
        return {
          provider: 'builtin-tutor-text',
          language,
          reply,
          replyUrdu: reply,
          nextQuestion: next,
          nextQuestionUrdu: next,
          remindsNoFinalAnswer: true,
        };
      }
      const reply = turnNumber >= 2 ? context.correctionDirection : 'Good start — keep focusing on that step.';
      const next = 'Try typing your next line in "Try again" above.';
      return {
        provider: 'builtin-tutor-text',
        language,
        reply,
        replyUrdu: reply,
        nextQuestion: next,
        nextQuestionUrdu: next,
        remindsNoFinalAnswer: true,
      };
    }

    if (/(answer|jawab|bata do|solve)/i.test(msg)) {
      const reply = 'Seedha jawab nahi doonga, chalo ek chhota step mil kar karte hain!';
      const next = context.correctionDirection || 'Pehla step kya hona chahiye?';
      return {
        provider: 'builtin-tutor-text',
        language,
        reply,
        replyUrdu: reply,
        nextQuestion: next,
        nextQuestionUrdu: next,
        remindsNoFinalAnswer: true,
      };
    }

    const reply = turnNumber >= 2 ? context.correctionDirection : 'Acha socha hai! Isi step par focus rakho.';
    const next = 'Apna agla step upar "Try again" box mein likh kar check karo.';
    return {
      provider: 'builtin-tutor-text',
      language,
      reply,
      replyUrdu: reply,
      nextQuestion: next,
      nextQuestionUrdu: next,
      remindsNoFinalAnswer: true,
    };
  }
}

export class GeminiTutorTextProvider implements UrduTutorProvider {
  readonly id = 'gemini-tutor-text';
  private fallback = new RuleBasedUrduTutorProvider();

  isConfigured(): boolean {
    return hasGeminiKey();
  }

  async startSession(context: TutorContext, _consentAccepted: boolean, _requestedMode: 'voice' | 'text'): Promise<TutorSessionResult> {
    const language = context.language || 'urdu';
    const opening = buildOpeningPrompt(context);
    return {
      sessionId: `gem-tutor-${Date.now()}`,
      provider: 'gemini-tutor-text',
      mode: 'text',
      language,
      status: 'ready',
      voiceAvailable: false,
      message: '',
      openingPrompt: opening,
      openingPromptUrdu: opening,
      disclosure: NEU_RECORDING_DISCLOSURE,
    };
  }

  async generateHint(
    context: TutorContext,
    studentMessage: string,
    turnNumber: number,
    history: Array<{ role: 'tutor' | 'student'; text: string }> = []
  ): Promise<TutorHintResult> {
    const language = context.language || 'urdu';
    if (!this.isConfigured()) {
      return this.fallback.generateHint(context, studentMessage, turnNumber);
    }

    const historyLines = history
      .slice(-6)
      .map((h) => `${h.role === 'tutor' ? 'Teacher' : 'Student'}: ${h.text}`)
      .join('\n');

    const langDirective =
      language === 'english'
        ? 'Respond in short, friendly, simple English.'
        : 'Respond in warm, simple Pakistani Roman Urdu mixed naturally with standard English math words.';

    const systemInstruction = `You are a friendly teacher helping a student fix ONE mistake.
${langDirective}

Rules:
1. Keep it short (1–2 sentences) and encouraging.
2. NEVER repeat a question you already asked. Read the conversation history carefully!
3. If the student answered your previous question correctly (even with a small typo like "postivie" for "positive"), praise them clearly ("Sahi kaha!" / "Exactly right!") and move to the NEXT small step (e.g. ask for the exact number or the next factor).
4. If the student answered incorrectly, gently point out why and guide them to reconsider that same step.
5. NEVER give the complete final solution all at once.
6. Use clean math symbols like ∫, eˣ, x² (never raw LaTeX like \\int or int(f*g)).
7. Never mention AI, models, checkers, credentials, or internal systems.

Problem: ${context.problemText}
Flagged line: ${context.incorrectStep}
Hint direction: ${context.correctionDirection}`;

    try {
      const text = await runGeminiWithFallback({
        systemInstruction,
        input: `${historyLines ? `Conversation so far:\n${historyLines}\n\n` : ''}Student: "${studentMessage}"`,
        timeoutMs: 22_000,
      });

      return {
        provider: 'gemini-tutor-text',
        language,
        reply: text,
        replyUrdu: text,
        nextQuestion: '',
        nextQuestionUrdu: '',
        remindsNoFinalAnswer: true,
      };
    } catch {
      return this.fallback.generateHint(context, studentMessage, turnNumber);
    }
  }
}

export class NeuUrduRealtimeProvider implements UrduTutorProvider {
  readonly id = 'neu-urdu-realtime-1';
  private textFallback: UrduTutorProvider;

  constructor(textFallback: UrduTutorProvider) {
    this.textFallback = textFallback;
  }

  isConfigured(): boolean {
    return hasNeuVoiceConfig();
  }

  async startSession(context: TutorContext, consentAccepted: boolean, requestedMode: 'voice' | 'text'): Promise<TutorSessionResult> {
    const language = context.language || 'urdu';
    if (requestedMode === 'voice' && !consentAccepted) {
      const opening = buildOpeningPrompt(context);
      return {
        sessionId: '',
        provider: 'neu-urdu-realtime-1',
        mode: 'voice',
        language,
        status: 'consent_required',
        voiceAvailable: this.isConfigured(),
        message: 'Please accept the voice consent notice to continue.',
        openingPrompt: opening,
        openingPromptUrdu: opening,
        disclosure: NEU_RECORDING_DISCLOSURE,
      };
    }

    // Never show developer credential warnings — silently fall back to typed teacher chat!
    if (requestedMode === 'voice' && !this.isConfigured()) {
      const fb = await this.textFallback.startSession(context, consentAccepted, 'text');
      return {
        ...fb,
        status: 'unavailable',
        voiceAvailable: false,
        message: '',
        unavailableReason: undefined,
      };
    }

    return this.textFallback.startSession(context, consentAccepted, 'text');
  }

  async generateHint(
    context: TutorContext,
    studentMessage: string,
    turnNumber: number,
    history?: Array<{ role: 'tutor' | 'student'; text: string }>
  ): Promise<TutorHintResult> {
    return this.textFallback.generateHint(context, studentMessage, turnNumber, history);
  }
}

export function createUrduTutorProvider(): UrduTutorProvider {
  const textProvider = hasGeminiKey()
    ? new GeminiTutorTextProvider()
    : new RuleBasedUrduTutorProvider();
  return new NeuUrduRealtimeProvider(textProvider);
}
