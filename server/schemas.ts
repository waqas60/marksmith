import { z } from 'zod';

export const AcademicLevelSchema = z.enum(['school', 'college', 'undergraduate', 'masters']);

export const SubjectIdSchema = z.enum([
  'mathematics',
  'physics',
  'chemistry',
  'biology',
  'computer_science',
  'electrical_engineering',
  'mechanical_engineering',
  'statistics',
  'economics',
  'english',
  'pakistan_studies',
  'islamiat',
  'history',
  'other',
]);

export const AssessmentTypeSchema = z.enum([
  'mathematical_solution',
  'numerical_problem',
  'conceptual_explanation',
  'short_answer',
  'long_written_answer',
  'proof_derivation',
  'programming_pseudocode',
  'technical_report',
  'analytical_critical',
  'laboratory_report',
]);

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
  pageNumber: z.number().int().min(1).optional(),
  kind: z.enum(['math_step', 'text_paragraph', 'code_block', 'equation', 'diagram_note']).optional(),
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

export const RubricCriterionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().min(1),
  weightLabel: z.string().min(1).default('Core'),
  source: z.enum(['official', 'ai_generated']),
  requiredAtLevel: AcademicLevelSchema.optional(),
});

export const AssessmentRubricSchema = z.object({
  source: z.enum(['official', 'ai_generated']),
  title: z.string().min(1),
  notice: z.string().optional(),
  criteria: z.array(RubricCriterionSchema).min(1),
});

export const ProposeRubricRequestSchema = z.object({
  academicLevel: AcademicLevelSchema,
  subject: SubjectIdSchema,
  assessmentType: AssessmentTypeSchema,
  questionText: z.string().optional(),
  officialRubricText: z.string().optional(),
});

export const ExtractRequestSchema = z.object({
  imageDataUrl: z
    .string()
    .min(20)
    .refine(
      (val) => /^data:image\/(png|jpeg|jpg|webp);base64,/.test(val),
      'Image must be a PNG, JPEG, or WebP data URL.'
    ),
  academicLevel: AcademicLevelSchema.optional(),
  subject: SubjectIdSchema.optional(),
  assessmentType: AssessmentTypeSchema.optional(),
  pageNumber: z.number().int().min(1).max(12).optional(),
});

export const ExtractPagesRequestSchema = z.object({
  pages: z
    .array(
      z.object({
        id: z.string().min(1),
        pageNumber: z.number().int().min(1).max(12),
        imageDataUrl: z
          .string()
          .min(20)
          .refine(
            (val) => /^data:image\/(png|jpeg|jpg|webp);base64,/.test(val),
            'Each page must be a PNG, JPEG, or WebP data URL.'
          ),
      })
    )
    .min(1)
    .max(8),
  academicLevel: AcademicLevelSchema,
  subject: SubjectIdSchema,
  assessmentType: AssessmentTypeSchema,
  questionText: z.string().optional(),
});

export const MarkStepInputSchema = z.object({
  id: z.string().min(1),
  originalText: z.string().min(1),
  normalizedExpression: z.string().min(1),
  confidence: z.number().min(0).max(1).default(1),
  boundingBox: BoundingBoxSchema.optional(),
  pageNumber: z.number().int().min(1).optional(),
  kind: z.enum(['math_step', 'text_paragraph', 'code_block', 'equation', 'diagram_note']).optional(),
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

export const EvaluateAssessmentRequestSchema = z.object({
  academicLevel: AcademicLevelSchema,
  subject: SubjectIdSchema,
  assessmentType: AssessmentTypeSchema,
  questionText: z.string().min(1),
  problemExpression: z.string().optional(),
  officialRubricText: z.string().max(4000).optional(),
  rubric: AssessmentRubricSchema.optional(),
  items: z.array(MarkStepInputSchema).min(1),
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
  academicLevel: AcademicLevelSchema.optional(),
  assessmentType: AssessmentTypeSchema.optional(),
  priorSteps: z.array(MarkStepInputSchema).optional(),
  targetStepIndex: z.number().int().min(0).optional(),
});

export const CorrectWrittenRequestSchema = z.object({
  academicLevel: AcademicLevelSchema,
  subject: SubjectIdSchema,
  assessmentType: AssessmentTypeSchema,
  questionText: z.string().min(1),
  criterionLabel: z.string().min(1),
  originalText: z.string().min(1),
  revisedText: z.string().min(1),
  previousIssue: z.string().min(1),
});

export const TutorSessionRequestSchema = z.object({
  consentAccepted: z.boolean(),
  mode: z.enum(['voice', 'text']).default('text'),
  language: z.enum(['urdu', 'english']).default('urdu'),
  academicLevel: AcademicLevelSchema.optional(),
  subjectLabel: z.string().optional(),
  problemText: z.string().min(1),
  verifiedSteps: z.array(z.string()).default([]),
  incorrectStep: z.string().min(1),
  mathematicalRule: z.string().min(1),
  correctionDirection: z.string().min(1),
  errorType: z.string().optional(),
});

export const TutorHintRequestSchema = z.object({
  language: z.enum(['urdu', 'english']).default('urdu'),
  academicLevel: AcademicLevelSchema.optional(),
  subjectLabel: z.string().optional(),
  problemText: z.string().min(1),
  verifiedSteps: z.array(z.string()).default([]),
  incorrectStep: z.string().min(1),
  mathematicalRule: z.string().min(1),
  correctionDirection: z.string().min(1),
  errorType: z.string().optional(),
  studentMessage: z.string().min(1).max(800),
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
