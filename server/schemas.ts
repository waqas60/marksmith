import { z } from 'zod';

export const BoundingBoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(0).max(1),
  height: z.number().min(0).max(1),
});

export const SubjectSchema = z.enum([
  'algebra',
  'linear_equation',
  'quadratic_equation',
  'rearrangement',
  'differentiation',
  'unknown',
]);

export const ExtractedStepSchema = z.object({
  id: z.string().min(1),
  originalText: z.string().min(1),
  normalizedExpression: z.string().min(1),
  confidence: z.number().min(0).max(1),
  boundingBox: BoundingBoxSchema,
  ambiguousSymbols: z.array(z.string()).optional(),
  note: z.string().optional(),
});

export const ExtractedProblemSchema = z.object({
  problem: z.object({
    originalText: z.string().min(1),
    normalizedExpression: z.string().min(1),
    variable: z.string().optional(),
    taskType: z.enum(['solve', 'simplify', 'rearrange', 'differentiate', 'unknown']).optional(),
  }),
  steps: z.array(ExtractedStepSchema).min(1),
  subject: SubjectSchema,
  needsStudentReview: z.boolean(),
  reviewReason: z.string().optional(),
});

export type BoundingBox = z.infer<typeof BoundingBoxSchema>;
export type ExtractedStep = z.infer<typeof ExtractedStepSchema>;
export type ExtractedProblem = z.infer<typeof ExtractedProblemSchema>;

export const ExtractRequestSchema = z.object({
  imageDataUrl: z
    .string()
    .min(20)
    .refine(
      (val) => /^data:image\/(png|jpeg|jpg|webp);base64,/.test(val),
      'Image must be a PNG, JPEG, or WebP data URL.'
    ),
});

export const MarkStepInputSchema = z.object({
  id: z.string().min(1),
  originalText: z.string().min(1),
  normalizedExpression: z.string().min(1),
  confidence: z.number().min(0).max(1).default(1),
  boundingBox: BoundingBoxSchema.optional(),
});

export const MarkSolutionRequestSchema = z.object({
  problem: z.object({
    originalText: z.string().min(1),
    normalizedExpression: z.string().min(1),
    variable: z.string().optional(),
    taskType: z.enum(['solve', 'simplify', 'rearrange', 'differentiate', 'unknown']).optional(),
  }),
  steps: z.array(MarkStepInputSchema).min(1),
  subject: SubjectSchema.optional(),
});

export const CorrectStepRequestSchema = z.object({
  problem: z.object({
    originalText: z.string().min(1),
    normalizedExpression: z.string().min(1),
    variable: z.string().optional(),
    taskType: z.enum(['solve', 'simplify', 'rearrange', 'differentiate', 'unknown']).optional(),
  }),
  previousVerifiedExpression: z.string().min(1),
  originalIncorrectExpression: z.string().min(1),
  proposedExpression: z.string().min(1),
  stepId: z.string().min(1),
  subject: SubjectSchema.optional(),
  priorSteps: z.array(MarkStepInputSchema).optional(),
  targetStepIndex: z.number().int().min(0).optional(),
});

export const TutorSessionRequestSchema = z.object({
  consentAccepted: z.boolean(),
  mode: z.enum(['voice', 'text']).default('text'),
  problemText: z.string().min(1),
  verifiedSteps: z.array(z.string()).default([]),
  incorrectStep: z.string().min(1),
  mathematicalRule: z.string().min(1),
  correctionDirection: z.string().min(1),
  errorType: z.string().optional(),
});

export const TutorHintRequestSchema = z.object({
  problemText: z.string().min(1),
  verifiedSteps: z.array(z.string()).default([]),
  incorrectStep: z.string().min(1),
  mathematicalRule: z.string().min(1),
  correctionDirection: z.string().min(1),
  errorType: z.string().optional(),
  studentMessage: z.string().min(1).max(600),
  turnNumber: z.number().int().min(1).max(10).default(1),
  history: z
    .array(
      z.object({
        role: z.enum(['tutor', 'student']),
        text: z.string(),
      })
    )
    .max(12)
    .optional(),
});
