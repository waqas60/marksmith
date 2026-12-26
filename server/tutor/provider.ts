import { GoogleGenAI } from '@google/genai';
import { hasGeminiKey, hasNeuVoiceConfig, serverConfig } from '../env.js';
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
  'Before enabling live microphone audio with NEU urdu-realtime-1: NEU’s free beta may record conversations, and its team may review recordings and transcripts according to NEU’s published terms. Marksmith does not store raw audio on its servers. Typed Urdu and English tutoring are always available.';

function buildOpeningPrompt(ctx: TutorContext): string {
  const lang = ctx.language || 'urdu';
  const err = ctx.errorType || '';
  const levelPrefix =
    ctx.academicLevel === 'masters'
      ? lang === 'english'
        ? 'At Master’s level, '
        : "Master's level par "
      : ctx.academicLevel === 'undergraduate'
      ? lang === 'english'
        ? 'At Undergraduate level, '
        : 'University level par '
      : '';

  if (lang === 'english') {
    if (err === 'sign_error' || err === 'transposition_error') {
      return `${levelPrefix}look closely at "${ctx.incorrectStep}". When moving a term across the equals sign, the inverse operation reverses its sign. How should this line be rewritten?`;
    }
    if (err === 'distribution_error' || err === 'missing_brackets') {
      return `${levelPrefix}check the bracket expansion in "${ctx.incorrectStep}". The factor outside must apply to every term inside. What changes when you distribute it completely?`;
    }
    if (err === 'cancellation_error') {
      return `${levelPrefix}examine the cancellation in "${ctx.incorrectStep}". You can only cancel common factors of the entire numerator. What is the valid first step here?`;
    }
    if (err === 'power_error' || err === 'differentiation_rule_error') {
      return `${levelPrefix}review "${ctx.incorrectStep}" against ${ctx.mathematicalRule}. Which term needs its exponent, coefficient, or constant derivative corrected?`;
    }
    if (err === 'division_by_zero') {
      return `${levelPrefix}notice that "${ctx.incorrectStep}" divides by a variable expression that could equal zero. How can you rearrange and factor instead?`;
    }
    if (err === 'unsupported_expression' || err === 'ambiguous_transcription') {
      return `${levelPrefix}I cannot verify "${ctx.incorrectStep}" automatically. Against the criterion "${ctx.mathematicalRule}", what reasoning, unit, assumption, or step should you confirm or strengthen?`;
    }
    return `${levelPrefix}let’s focus strictly on "${ctx.incorrectStep}" under "${ctx.mathematicalRule}". ${ctx.correctionDirection} What change would you propose first?`;
  }

  // Pakistani Roman Urdu
  if (err === 'sign_error' || err === 'transposition_error') {
    const minusNum = ctx.incorrectStep.match(/-\s*(\d+)/);
    if (minusNum) {
      return `${levelPrefix}is line ko dekho: "${ctx.incorrectStep}". Yahan tumne minus ${minusNum[1]} ko doosri taraf le ja kar minus hi rakha hai. Socho, agar dono taraf ${minusNum[1]} add karein, toh equation kya banegi?`;
    }
    return `${levelPrefix}is line ko gaur se dekho: "${ctx.incorrectStep}". Jab koi term equals ke doosri taraf jaati hai, toh uska sign badal jaata hai. Sahi sign kya hona chahiye?`;
  }
  if (err === 'distribution_error' || err === 'missing_brackets') {
    return `${levelPrefix}yahan bracket kholte waqt ek term miss ho gayi: "${ctx.incorrectStep}". Bahar wali value ko andar ki har term se multiply karna hota hai. Dobara multiply kar ke batao kya banega?`;
  }
  if (err === 'cancellation_error') {
    return `${levelPrefix}is line "${ctx.incorrectStep}" mein cancellation ka tareeqa check karo. Sirf ek term ko cancel nahi kar sakte jab beech mein plus ya minus ho. Pehle har term ko alag divide karo — kya aayega?`;
  }
  if (err === 'power_error' || err === 'differentiation_rule_error') {
    return `${levelPrefix}apne step "${ctx.incorrectStep}" ko ek baar phir dekho. Power rule mein exponent multiply hota hai aur power se 1 kam hota hai, aur constant ka derivative 0 hota hai. Batao kis term ko badalna hai?`;
  }
  if (err === 'division_by_zero') {
    return `${levelPrefix}dhyan se dekho: "${ctx.incorrectStep}" mein variable se divide kiya hai jo zero ho sakta hai. Factor karne ka tareeqa socho — pehla step kya hoga?`;
  }
  return `${levelPrefix}chalo sirf is nuqtay ko dekhte hain: "${ctx.incorrectStep}". Criterion/rule hai: ${ctx.mathematicalRule}. Tumhare khayal mein is mein kya behtari ya tabdeeli honi chahiye?`;
}

export class RuleBasedUrduTutorProvider implements UrduTutorProvider {
  readonly id = 'builtin-tutor-text';

  isConfigured(): boolean {
    return true;
  }

  async startSession(context: TutorContext, _consentAccepted: boolean, requestedMode: 'voice' | 'text'): Promise<TutorSessionResult> {
    const language = context.language || 'urdu';
    const opening = buildOpeningPrompt(context);
    return {
      sessionId: `local-${Date.now()}`,
      provider: 'builtin-tutor-text',
      mode: 'text',
      language,
      status: 'ready',
      voiceAvailable: false,
      message:
        requestedMode === 'voice'
          ? 'Live NEU urdu-realtime-1 voice is not configured in this environment. Using the typed tutor fallback.'
          : `Typed ${language === 'english' ? 'Academic English' : 'Pakistani Urdu'} tutor ready.`,
      openingPrompt: opening,
      openingPromptUrdu: opening,
      disclosure: NEU_RECORDING_DISCLOSURE,
    };
  }

  async generateHint(context: TutorContext, studentMessage: string, turnNumber: number): Promise<TutorHintResult> {
    const language = context.language || 'urdu';
    const msg = studentMessage.toLowerCase();
    const rule = context.mathematicalRule;

    if (language === 'english') {
      if (/(answer|solution|give me|tell me|complete)/i.test(msg)) {
        const reply = 'I will not hand over the complete answer directly — working through the gap builds real mastery.';
        const next = `Focus on "${rule}": ${context.correctionDirection} Try submitting your revised step or paragraph below.`;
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
      if (turnNumber >= 2) {
        const reply = `Focused hint: ${context.correctionDirection}`;
        const next = 'Submit your revised step or explanation below so Marksmith can re-evaluate it.';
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
      const reply = `Good thinking. Keep your revision anchored to "${rule}".`;
      const next = `${context.correctionDirection} How would you rewrite "${context.incorrectStep}"?`;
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

    if (/(answer|jawab|bata do|solve kar|complete)/i.test(msg)) {
      const reply = 'Main seedha poora jawab nahi doonga, kyunki khud samajhna zaroori hai! Chalo sirf ek hissa mil kar theek karte hain.';
      const next = `${context.correctionDirection} — is rule (${rule}) ke mutabiq apna revised step neeche check karo.`;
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

    if (/(plus|add|\+|jama|minus|subtract|-\s|ulta|sign|unit|assumption|limitation|edge|complexity)/i.test(msg)) {
      const reply = 'Bilkul sahi direction mein soch rahe ho! Yeh point examiner ke criteria se seedha jurta hai.';
      const next = 'Ab apna naya step ya revised paragraph neeche revision box mein likh kar recheck karo.';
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

    if (turnNumber >= 2) {
      const reply = `Hint: ${context.correctionDirection}`;
      const next = 'Apni revision neeche box mein daal kar verify ya re-evaluate karo.';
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

    const reply = `Acha sawal hai. Yad rakho, yahan asal focus "${rule}" hai.`;
    const next = `${context.correctionDirection} Ab batao "${context.incorrectStep}" mein kya tabdeeli honi chahiye?`;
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

  async startSession(context: TutorContext, _consentAccepted: boolean, requestedMode: 'voice' | 'text'): Promise<TutorSessionResult> {
    const language = context.language || 'urdu';
    const opening = buildOpeningPrompt(context);
    return {
      sessionId: `gem-tutor-${Date.now()}`,
      provider: 'gemini-tutor-text',
      mode: 'text',
      language,
      status: 'ready',
      voiceAvailable: false,
      message:
        requestedMode === 'voice'
          ? 'Live NEU urdu-realtime-1 voice credentials are not configured. Using typed Gemini-assisted tutor.'
          : `Typed ${language === 'english' ? 'Academic English' : 'Pakistani Urdu'} tutor ready.`,
      openingPrompt: opening,
      openingPromptUrdu: opening,
      disclosure: NEU_RECORDING_DISCLOSURE,
      unavailableReason: requestedMode === 'voice' && !hasNeuVoiceConfig()
        ? 'NEU_URDU_REALTIME_URL and NEU_API_KEY are not configured on the server.'
        : undefined,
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

    const ai = new GoogleGenAI({ apiKey: serverConfig.geminiApiKey });
    const historyLines = history
      .slice(-6)
      .map((h) => `${h.role === 'tutor' ? 'Teacher' : 'Student'}: ${h.text}`)
      .join('\n');

    const langDirective =
      language === 'english'
        ? 'Respond in crisp, scholarly Academic English matched to the student’s academic level.'
        : 'Respond in simple everyday Pakistani Roman Urdu mixed naturally with standard English academic/mathematical terms.';

    const systemInstruction = `You are a focused Marksmith academic teacher guiding a student on ONE specific issue.
${langDirective}

Academic Level: ${context.academicLevel || 'undergraduate'}
Subject: ${context.subjectLabel || 'General'}
Strict rules:
1. Never act as a general chatbot. Stay strictly on the flagged step/criterion below.
2. NEVER reveal the complete final solution or full model essay.
3. Ask exactly ONE focused question that helps the student fix or deepen the work themselves.
4. Keep your reply concise (2–3 sentences).
5. Remind the student that final mathematical verification happens in the deterministic checker or rubric re-evaluation box.

Context:
- Question: ${context.problemText}
- Previously verified items: ${context.verifiedSteps.length ? context.verifiedSteps.join(' | ') : 'None yet'}
- Flagged item: ${context.incorrectStep}
- Rule / Criterion: ${context.mathematicalRule}
- Direction: ${context.correctionDirection}`;

    try {
      const interaction = await ai.interactions.create({
        model: serverConfig.geminiModel,
        system_instruction: systemInstruction,
        input: `${historyLines ? `Recent turns:\n${historyLines}\n\n` : ''}Student said: "${studentMessage}"`,
        store: false,
      });

      const text = interaction.output_text?.trim();
      if (!text) return this.fallback.generateHint(context, studentMessage, turnNumber);

      const next =
        language === 'english'
          ? 'Enter your revised step or paragraph in the revision box below to recheck.'
          : 'Apna revised step ya paragraph neeche box mein daal kar verify karo.';
      return {
        provider: 'gemini-tutor-text',
        language,
        reply: text,
        replyUrdu: text,
        nextQuestion: next,
        nextQuestionUrdu: next,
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
        message: 'Explicit consent is required before enabling live voice tutoring.',
        openingPrompt: opening,
        openingPromptUrdu: opening,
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
          'NEU urdu-realtime-1 voice API is not configured in this environment. Set NEU_URDU_REALTIME_URL and NEU_API_KEY once authorized access is obtained.',
      };
    }

    if (requestedMode === 'voice' && this.isConfigured()) {
      const opening = buildOpeningPrompt(context);
      return {
        sessionId: `neu-auth-${Date.now()}`,
        provider: 'neu-urdu-realtime-1',
        mode: 'voice',
        language,
        status: 'unavailable',
        voiceAvailable: false,
        message:
          'NEU credentials are present, but the official urdu-realtime-1 browser streaming SDK/token handshake must be verified against your authorized NEU beta docs before streaming live audio.',
        openingPrompt: opening,
        openingPromptUrdu: opening,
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
    ? new GeminiTutorTextProvider()
    : new RuleBasedUrduTutorProvider();
  return new NeuUrduRealtimeProvider(textProvider);
}
