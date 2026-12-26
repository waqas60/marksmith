import { GoogleGenAI } from '@google/genai';
import { hasGeminiKey, hasNeuVoiceConfig, serverConfig } from '../env.js';

export interface TutorContext {
  problemText: string;
  verifiedSteps: string[];
  incorrectStep: string;
  mathematicalRule: string;
  correctionDirection: string;
  errorType?: string;
}

export interface TutorSessionResult {
  sessionId: string;
  provider: 'neu-urdu-realtime-1' | 'gemini-urdu-text' | 'builtin-urdu-text';
  mode: 'voice' | 'text';
  status: 'ready' | 'unavailable' | 'consent_required';
  voiceAvailable: boolean;
  message: string;
  openingPromptUrdu: string;
  disclosure: string;
  unavailableReason?: string;
  wsConfig?: {
    note: string;
  };
}

export interface TutorHintResult {
  provider: 'gemini-urdu-text' | 'builtin-urdu-text';
  replyUrdu: string;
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
  'Before enabling live microphone audio with NEU urdu-realtime-1: NEU’s free beta may record conversations, and its team may review recordings and transcripts according to NEU’s published terms. Marksmith does not store raw audio on its servers. You can always use the typed Urdu tutor instead.';

/**
 * Generates a grounded Socratic opening prompt in simple Pakistani Urdu
 * without revealing the complete final answer.
 */
function buildOpeningUrduPrompt(ctx: TutorContext): string {
  const err = ctx.errorType || '';
  if (err === 'sign_error' || err === 'transposition_error') {
    const minusNum = ctx.incorrectStep.match(/-\s*(\d+)/);
    if (minusNum) {
      return `Is line ko dekho: "${ctx.incorrectStep}". Yahan tumne minus ${minusNum[1]} ko doosri taraf le ja kar minus hi rakha hai. Socho, agar dono taraf ${minusNum[1]} add karein, toh equation kya banegi?`;
    }
    return `Is line ko gaur se dekho: "${ctx.incorrectStep}". Jab koi term equals ke doosri taraf jaati hai, toh uska sign badal jaata hai. Tumhare khayal mein sahi sign kya hona chahiye?`;
  }
  if (err === 'distribution_error' || err === 'missing_brackets') {
    return `Yahan bracket kholte waqt ek term miss ho gayi: "${ctx.incorrectStep}". Bracket ke bahar wali value ko andar ki har term se multiply karna hota hai. Dobara multiply kar ke batao kya banega?`;
  }
  if (err === 'cancellation_error') {
    return `Is line "${ctx.incorrectStep}" mein cancellation ka tareeqa check karo. Sirf ek term ko cancel nahi kar sakte jab beech mein plus ya minus ho. Pehle har term ko alag divide kar ke dekho — kya aayega?`;
  }
  if (err === 'power_error' || err === 'differentiation_rule_error') {
    return `Apne derivative step "${ctx.incorrectStep}" ko ek baar phir dekho. Power rule mein exponent ko multiply karte hain aur power se 1 kam karte hain, aur constant ka derivative 0 hota hai. Batao kis term ko badalna hai?`;
  }
  if (err === 'division_by_zero') {
    return `Dhyan se dekho: "${ctx.incorrectStep}" mein tumne aise variable se divide kiya jo zero ho sakta hai. Zero se divide karne ki bajaye sab terms ek taraf la kar factor karne ka tareeqa socho — pehla step kya hoga?`;
  }
  return `Chalo mil kar is step ko dekhte hain: "${ctx.incorrectStep}". Rule hai: ${ctx.mathematicalRule}. Tumhare khayal mein is line mein kya chhoti tabdeeli karni chahiye?`;
}

/**
 * Rule-based Socratic Pakistani Urdu tutor fallback (no fake voice, no API required).
 */
export class RuleBasedUrduTutorProvider implements UrduTutorProvider {
  readonly id = 'builtin-urdu-text';

  isConfigured(): boolean {
    return true;
  }

  async startSession(context: TutorContext, _consentAccepted: boolean, requestedMode: 'voice' | 'text'): Promise<TutorSessionResult> {
    return {
      sessionId: `local-${Date.now()}`,
      provider: 'builtin-urdu-text',
      mode: 'text',
      status: 'ready',
      voiceAvailable: false,
      message:
        requestedMode === 'voice'
          ? 'Live NEU urdu-realtime-1 voice is not connected yet in this environment. Switched honestly to the built-in typed Urdu tutor.'
          : 'Typed Pakistani Urdu tutor ready.',
      openingPromptUrdu: buildOpeningUrduPrompt(context),
      disclosure: NEU_RECORDING_DISCLOSURE,
    };
  }

  async generateHint(context: TutorContext, studentMessage: string, turnNumber: number): Promise<TutorHintResult> {
    const msg = studentMessage.toLowerCase();
    const rule = context.mathematicalRule;

    // Gentle encouragement when student asks for direct answer
    if (/(answer|jawab|bata do|solve kar|complete)/i.test(msg)) {
      return {
        provider: 'builtin-urdu-text',
        replyUrdu:
          'Main seedha poora jawab nahi doonga, kyunki samajhna zaroori hai! Chalo sirf ek chhota step mil kar karte hain.',
        nextQuestionUrdu: `${context.correctionDirection} — is rule (${rule}) ke mutabiq sirf is ek line ko dobara likh kar neeche check karo.`,
        remindsNoFinalAnswer: true,
      };
    }

    // Acknowledge positive sign/inverse thinking
    if (/(plus|add|\+|jama|minus|subtract|-\s|ulta|sign)/i.test(msg)) {
      return {
        provider: 'builtin-urdu-text',
        replyUrdu: 'Bilkul sahi soch rahe ho! Inverse operation se sign badalta hai aur equation balance rehti hai.',
        nextQuestionUrdu: `Ab "${context.incorrectStep}" ki jagah apna naya step neeche "Check my correction" box mein likh kar verify karo.`,
        remindsNoFinalAnswer: true,
      };
    }

    // Acknowledge multiply/distribute/bracket thinking
    if (/(multiply|zarb|bracket|both|har|dono|distribute)/i.test(msg)) {
      return {
        provider: 'builtin-urdu-text',
        replyUrdu: 'Shabash! Yehi concept hai — har term ko barabar treat karna hota hai.',
        nextQuestionUrdu: 'Ab corrected line likh kar verify karo taake math engine isay confirm kar de.',
        remindsNoFinalAnswer: true,
      };
    }

    // Acknowledge derivative/power rule thinking
    if (/(power|constant|zero|0|derivative|diff|exponent)/i.test(msg)) {
      return {
        provider: 'builtin-urdu-text',
        replyUrdu: 'Acha nuqta pakra hai! Constant ka derivative zero hota hai aur variable ki power ek kam hoti hai.',
        nextQuestionUrdu: 'Apna naya derivative expression neeche box mein daal kar check karo.',
        remindsNoFinalAnswer: true,
      };
    }

    if (turnNumber >= 2) {
      return {
        provider: 'builtin-urdu-text',
        replyUrdu: `Hint: ${context.correctionDirection}`,
        nextQuestionUrdu: 'Apna proposed step neeche correction box mein likho — Marksmith ka math checker foran bata dega ke woh sahi hai ya nahi.',
        remindsNoFinalAnswer: true,
      };
    }

    return {
      provider: 'builtin-urdu-text',
      replyUrdu: `Acha sawal hai. Yad rakho, yahan asal rule "${rule}" hai.`,
      nextQuestionUrdu: `${context.correctionDirection} Ab soch kar batao, "${context.incorrectStep}" mein kya badalna chahiye?`,
      remindsNoFinalAnswer: true,
    };
  }
}

/**
 * Gemini-assisted typed Pakistani Urdu Socratic tutor.
 * Only called when GEMINI_API_KEY is configured on the server.
 * Math correctness always stays in the deterministic engine.
 */
export class GeminiUrduTextTutorProvider implements UrduTutorProvider {
  readonly id = 'gemini-urdu-text';
  private fallback = new RuleBasedUrduTutorProvider();

  isConfigured(): boolean {
    return hasGeminiKey();
  }

  async startSession(context: TutorContext, consentAccepted: boolean, requestedMode: 'voice' | 'text'): Promise<TutorSessionResult> {
    return {
      sessionId: `gem-urdu-${Date.now()}`,
      provider: 'gemini-urdu-text',
      mode: 'text',
      status: 'ready',
      voiceAvailable: false,
      message:
        requestedMode === 'voice'
          ? 'Live NEU urdu-realtime-1 voice credentials are not configured. Using typed Pakistani Urdu tutor powered by Gemini.'
          : 'Typed Pakistani Urdu tutor ready.',
      openingPromptUrdu: buildOpeningUrduPrompt(context),
      disclosure: NEU_RECORDING_DISCLOSURE,
      unavailableReason: requestedMode === 'voice' && !hasNeuVoiceConfig()
        ? 'NEU_URDU_REALTIME_URL and NEU_API_KEY are not set on the server.'
        : undefined,
    };
  }

  async generateHint(
    context: TutorContext,
    studentMessage: string,
    turnNumber: number,
    history: Array<{ role: 'tutor' | 'student'; text: string }> = []
  ): Promise<TutorHintResult> {
    if (!this.isConfigured()) {
      return this.fallback.generateHint(context, studentMessage, turnNumber);
    }

    const ai = new GoogleGenAI({ apiKey: serverConfig.geminiApiKey });
    const historyLines = history
      .slice(-6)
      .map((h) => `${h.role === 'tutor' ? 'Teacher' : 'Student'}: ${h.text}`)
      .join('\n');

    const systemInstruction = `You are a warm, focused Pakistani mathematics teacher helping a student understand ONE specific mistake in Roman Urdu (simple everyday Pakistani Urdu mixed naturally with standard English math terms like "sign", "equation", "bracket", "add", "subtract", "power rule", "factor").

Strict rules:
1. You ONLY help with this single mistake. Never act as a general chatbot.
2. NEVER give the complete final answer or final solution outright.
3. Ask exactly ONE focused question that nudges the student to propose the corrected step themselves.
4. Keep your response concise (2 to 3 short sentences max).
5. You do NOT decide mathematical correctness—remind the student to enter their proposed line in the correction box so Marksmith's deterministic checker verifies it.

Grounded context (from the deterministic math checker):
- Original problem: ${context.problemText}
- Previously verified steps: ${context.verifiedSteps.length ? context.verifiedSteps.join(' | ') : 'None yet'}
- First confirmed incorrect step: ${context.incorrectStep}
- Mathematical rule: ${context.mathematicalRule}
- Verified correction direction: ${context.correctionDirection}`;

    try {
      const interaction = await ai.interactions.create({
        model: serverConfig.geminiModel,
        system_instruction: systemInstruction,
        input: `${historyLines ? `Recent turns:\n${historyLines}\n\n` : ''}Student just said: "${studentMessage}"\nRespond in simple Pakistani Roman Urdu with a short hint and ONE question.`,
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        return this.fallback.generateHint(context, studentMessage, turnNumber);
      }

      return {
        provider: 'gemini-urdu-text',
        replyUrdu: text,
        nextQuestionUrdu: 'Apna corrected step neeche box mein likh kar verify karo.',
        remindsNoFinalAnswer: true,
      };
    } catch {
      return this.fallback.generateHint(context, studentMessage, turnNumber);
    }
  }
}

/**
 * Adapter for NEU's experimental urdu-realtime-1 speech-to-speech model.
 * IMPORTANT: Never invents undocumented endpoints or fakes a live voice stream.
 * Activates only when official NEU endpoint & API credentials are supplied via environment.
 */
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
    if (requestedMode === 'voice' && !consentAccepted) {
      return {
        sessionId: '',
        provider: 'neu-urdu-realtime-1',
        mode: 'voice',
        status: 'consent_required',
        voiceAvailable: this.isConfigured(),
        message: 'Explicit consent is required before enabling live voice tutoring.',
        openingPromptUrdu: buildOpeningUrduPrompt(context),
        disclosure: NEU_RECORDING_DISCLOSURE,
      };
    }

    if (requestedMode === 'voice' && !this.isConfigured()) {
      const fb = await this.textFallback.startSession(context, consentAccepted, 'voice');
      return {
        ...fb,
        status: 'unavailable',
        voiceAvailable: false,
        unavailableReason:
          'NEU urdu-realtime-1 voice API is not publicly configured in this environment. Set NEU_URDU_REALTIME_URL and NEU_API_KEY once authorized access is obtained.',
      };
    }

    if (requestedMode === 'voice' && this.isConfigured()) {
      // Do not proxy raw credentials to the client; confirm server-side authorization only.
      return {
        sessionId: `neu-auth-${Date.now()}`,
        provider: 'neu-urdu-realtime-1',
        mode: 'voice',
        status: 'unavailable',
        voiceAvailable: false,
        message:
          'NEU credentials are present, but the official urdu-realtime-1 browser streaming SDK/token handshake must be verified against your authorized NEU beta docs before enabling live microphone streaming.',
        openingPromptUrdu: buildOpeningUrduPrompt(context),
        disclosure: NEU_RECORDING_DISCLOSURE,
        unavailableReason: 'Verify official NEU session token protocol before streaming live audio.',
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
    ? new GeminiUrduTextTutorProvider()
    : new RuleBasedUrduTutorProvider();
  return new NeuUrduRealtimeProvider(textProvider);
}
