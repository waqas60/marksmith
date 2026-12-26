export type AcademicLevelId = 'school' | 'college' | 'undergraduate' | 'masters';

export type SubjectId =
  | 'mathematics'
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'computer_science'
  | 'electrical_engineering'
  | 'mechanical_engineering'
  | 'statistics'
  | 'economics'
  | 'english'
  | 'pakistan_studies'
  | 'islamiat'
  | 'history'
  | 'other';

export type AssessmentTypeId =
  | 'mathematical_solution'
  | 'numerical_problem'
  | 'conceptual_explanation'
  | 'short_answer'
  | 'long_written_answer'
  | 'proof_derivation'
  | 'programming_pseudocode'
  | 'technical_report'
  | 'analytical_critical'
  | 'laboratory_report';

export type SubjectDomainGroup =
  | 'math_engineering'
  | 'physical_sciences'
  | 'life_sciences'
  | 'computing'
  | 'quant_social'
  | 'humanities'
  | 'language'
  | 'general';

export interface AcademicLevelProfile {
  id: AcademicLevelId;
  label: string;
  shortLabel: string;
  audience: string;
  depthStandard: string;
  terminologyExpectation: string;
  reasoningExpectation: string;
  minimumRecommendedWords: number;
  strictnessWeights: {
    accuracy: number;
    reasoning: number;
    completeness: number;
    depthAndCritique: number;
  };
  evaluationChecklist: string[];
}

export interface SubjectProfile {
  id: SubjectId;
  label: string;
  domain: SubjectDomainGroup;
  verificationMode: 'hybrid_deterministic' | 'rubric_evidence';
  domainFocus: string;
  coreChecks: string[];
  honestyNote: string;
  requiresUnitsHint: boolean;
  supportsMathEngine: boolean;
}

export interface AssessmentTypeProfile {
  id: AssessmentTypeId;
  label: string;
  structureExpectation: string;
  recommendedFor: SubjectDomainGroup[];
  defaultCriteriaFocus: string[];
}

export interface RubricCriterion {
  id: string;
  label: string;
  description: string;
  weightLabel: string; // Qualitative weight label (e.g. "Essential", "High", "Core") — no fabricated exam scores
  source: 'official' | 'ai_generated';
  requiredAtLevel?: AcademicLevelId;
}

export interface AssessmentRubric {
  source: 'official' | 'ai_generated';
  title: string;
  notice?: string;
  criteria: RubricCriterion[];
}

export const ACADEMIC_LEVELS: AcademicLevelProfile[] = [
  {
    id: 'school',
    label: 'School',
    shortLabel: 'School',
    audience: 'Grades 6–10 / O-Level / Matriculation',
    depthStandard: 'Clear definitions, foundational concepts, accurate basic calculations, and straightforward explanations.',
    terminologyExpectation: 'Use accurate core vocabulary taught in class without skipping basic meanings.',
    reasoningExpectation: 'Show each main step clearly so the teacher can follow how the answer was reached.',
    minimumRecommendedWords: 20,
    strictnessWeights: {
      accuracy: 0.45,
      reasoning: 0.25,
      completeness: 0.25,
      depthAndCritique: 0.05,
    },
    evaluationChecklist: [
      'Directly answers what the question asked',
      'Uses core concepts and definitions accurately',
      'Shows straightforward calculation or explanation steps',
      'States a clear final answer or takeaway',
    ],
  },
  {
    id: 'college',
    label: 'College / Intermediate',
    shortLabel: 'College',
    audience: 'FSc / A-Level / Higher Secondary',
    depthStandard: 'Structured answers, multi-step numerical work, formula selection, derivations, and clear conceptual linkage.',
    terminologyExpectation: 'Apply standard disciplinary terms, laws, equations, and correct SI units consistently.',
    reasoningExpectation: 'Justify why a formula, law, or step applies rather than writing bare results.',
    minimumRecommendedWords: 50,
    strictnessWeights: {
      accuracy: 0.35,
      reasoning: 0.3,
      completeness: 0.2,
      depthAndCritique: 0.15,
    },
    evaluationChecklist: [
      'Identifies the governing law, formula, or principle',
      'Shows complete intermediate derivations or numerical substitutions',
      'Preserves units, signs, and boundary conditions',
      'Organizes explanation logically with a supported conclusion',
    ],
  },
  {
    id: 'undergraduate',
    label: 'Undergraduate',
    shortLabel: 'Undergrad',
    audience: 'BS / BSc / BE / BA University Coursework',
    depthStandard: 'Rigorous problem solving, formal proofs, algorithm/complexity analysis, lab reasoning, and structured technical arguments.',
    terminologyExpectation: 'Use precise domain terminology, formal notation, explicit assumptions, and analytical framing.',
    reasoningExpectation: 'Every transformation, design choice, or claim should connect causally to evidence, axioms, or principles.',
    minimumRecommendedWords: 90,
    strictnessWeights: {
      accuracy: 0.28,
      reasoning: 0.3,
      completeness: 0.17,
      depthAndCritique: 0.25,
    },
    evaluationChecklist: [
      'States key assumptions, definitions, or constraints explicitly',
      'Demonstrates rigorous derivation, proof, algorithm, or analytical logic',
      'Addresses edge cases, error sources, or counter-considerations',
      'Links evidence or results directly to a defensible conclusion',
    ],
  },
  {
    id: 'masters',
    label: "Master's / Postgraduate",
    shortLabel: "Master's",
    audience: 'MS / MPhil / MSc / Graduate Research & Seminars',
    depthStandard: 'Advanced theoretical depth, methodological justification, critical evaluation, explicit assumptions, limitations, and evidence-based synthesis.',
    terminologyExpectation: 'Demonstrate graduate-level precision, formal rigor, and nuanced distinction between assumptions, models, and empirical findings.',
    reasoningExpectation: 'Critically interrogate methods, trade-offs, boundary conditions, limitations, and competing interpretations.',
    minimumRecommendedWords: 140,
    strictnessWeights: {
      accuracy: 0.22,
      reasoning: 0.28,
      completeness: 0.15,
      depthAndCritique: 0.35,
    },
    evaluationChecklist: [
      'Justifies methodology, model choice, or theoretical framework',
      'Makes assumptions, constraints, and validity conditions explicit',
      'Provides critical evaluation of limitations, trade-offs, or uncertainty',
      'Maintains logical consistency across advanced claims and evidence',
      'Draws calibrated conclusions without overclaiming beyond evidence',
    ],
  },
];

export const SUBJECTS: SubjectProfile[] = [
  {
    id: 'mathematics',
    label: 'Mathematics',
    domain: 'math_engineering',
    verificationMode: 'hybrid_deterministic',
    domainFocus: 'Symbolic equivalence, transformations, assumptions, proofs, and first-error identification.',
    coreChecks: ['Algebraic equivalence', 'Formula & sign accuracy', 'Domain & zero-division assumptions', 'Logical step justification', 'Final solution consistency'],
    honestyNote: 'Deterministic symbolic checking covers algebraic simplification, linear/basic quadratic equations, rearrangement, and basic differentiation. Advanced proofs, integration, and multi-page theorems use evidence-based review and may be flagged Needs review.',
    requiresUnitsHint: false,
    supportsMathEngine: true,
  },
  {
    id: 'physics',
    label: 'Physics',
    domain: 'physical_sciences',
    verificationMode: 'hybrid_deterministic',
    domainFocus: 'Governing physical laws, algebraic manipulation, units, signs/vectors, assumptions, and physical interpretation.',
    coreChecks: ['Governing law / equation', 'Algebraic manipulation', 'Units & dimensional consistency', 'Physical assumptions (e.g. idealizations)', 'Reasonableness of result'],
    honestyNote: 'Symbolic steps are checked deterministically where applicable; vector diagrams, experimental apparatus, and conceptual nuance are rubric-assisted and labeled accordingly.',
    requiresUnitsHint: true,
    supportsMathEngine: true,
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    domain: 'physical_sciences',
    verificationMode: 'hybrid_deterministic',
    domainFocus: 'Chemical principles, equations, stoichiometry/balancing, units, conditions, and mechanistic explanations.',
    coreChecks: ['Balanced equations / laws', 'Stoichiometric & numerical steps', 'Units & concentration notation', 'Reaction conditions & assumptions', 'Conceptual explanation'],
    honestyNote: 'Numerical algebra can be verified deterministically; drawn molecular structures, stereochemistry, and lab observations are flagged for human review when uncertain.',
    requiresUnitsHint: true,
    supportsMathEngine: true,
  },
  {
    id: 'biology',
    label: 'Biology',
    domain: 'life_sciences',
    verificationMode: 'rubric_evidence',
    domainFocus: 'Scientific terminology, biological mechanisms, structure–function relationships, sequences, and missing concepts.',
    coreChecks: ['Accurate biological terminology', 'Process sequence & causality', 'Structure–function relationships', 'Key mechanisms & missing terms', 'Clarity of diagram/text references'],
    honestyNote: 'Rubric- and evidence-based evaluation only. No deterministic symbolic grading applies to biological prose or hand-drawn anatomical diagrams.',
    requiresUnitsHint: false,
    supportsMathEngine: false,
  },
  {
    id: 'computer_science',
    label: 'Computer Science',
    domain: 'computing',
    verificationMode: 'rubric_evidence',
    domainFocus: 'Algorithm correctness, control flow, edge cases, time/space complexity, invariants, and technical justification.',
    coreChecks: ['Algorithm / program logic', 'Edge cases & boundary handling', 'Time & space complexity', 'Data structure suitability', 'Code clarity & explanation'],
    honestyNote: 'Evaluation checks structure, reasoning, and stated complexity from text. Marksmith does not execute arbitrary handwritten code in a compiler.',
    requiresUnitsHint: false,
    supportsMathEngine: false,
  },
  {
    id: 'electrical_engineering',
    label: 'Electrical Engineering',
    domain: 'math_engineering',
    verificationMode: 'hybrid_deterministic',
    domainFocus: 'Circuit laws, transforms, equations, units, engineering assumptions, sign conventions, and analytical conclusions.',
    coreChecks: ['Circuit / system law selection', 'Sign conventions & algebra', 'Engineering units & prefixes', 'Assumptions (linear, steady-state, ideal)', 'Design / analytical interpretation'],
    honestyNote: 'Algebraic equation steps can be checked deterministically. Schematic topology and complex phasor/Laplace diagrams are marked Needs review if ambiguous.',
    requiresUnitsHint: true,
    supportsMathEngine: true,
  },
  {
    id: 'mechanical_engineering',
    label: 'Mechanical Engineering',
    domain: 'math_engineering',
    verificationMode: 'hybrid_deterministic',
    domainFocus: 'Equilibrium/conservation equations, units, sign conventions, boundary assumptions, derivations, and feasibility.',
    coreChecks: ['Conservation / governing equations', 'Units & dimensional checks', 'Boundary conditions & assumptions', 'Algebraic derivation steps', 'Physical / engineering reasonableness'],
    honestyNote: 'Algebraic steps are checked deterministically where possible; free-body diagrams and CAD/sketch annotations require human verification when ambiguous.',
    requiresUnitsHint: true,
    supportsMathEngine: true,
  },
  {
    id: 'statistics',
    label: 'Statistics',
    domain: 'quant_social',
    verificationMode: 'hybrid_deterministic',
    domainFocus: 'Estimator/test selection, calculations, distributional assumptions, interpretation of metrics, and conclusions.',
    coreChecks: ['Formula / test selection', 'Calculation steps', 'Statistical assumptions (independence, normality)', 'Correct interpretation of results', 'Limitations & uncertainty'],
    honestyNote: 'Core algebraic steps can be checked deterministically. Full dataset verification, p-value tables, and plot readings require explicit inputs or teacher review.',
    requiresUnitsHint: false,
    supportsMathEngine: true,
  },
  {
    id: 'economics',
    label: 'Economics',
    domain: 'quant_social',
    verificationMode: 'hybrid_deterministic',
    domainFocus: 'Economic models, algebraic calculations, assumptions (e.g. ceteris paribus), graphical logic, and policy analysis.',
    coreChecks: ['Model / concept accuracy', 'Calculations & elasticities', 'Explicit assumptions', 'Graphical / causal shifts', 'Analytical conclusion & trade-offs'],
    honestyNote: 'Quantitative equations are verified where applicable; qualitative policy arguments and hand-drawn curves use rubric-based feedback.',
    requiresUnitsHint: false,
    supportsMathEngine: true,
  },
  {
    id: 'english',
    label: 'English',
    domain: 'language',
    verificationMode: 'rubric_evidence',
    domainFocus: 'Reading comprehension, thesis clarity, argument development, grammar, tone, cohesion, and responsiveness to the prompt.',
    coreChecks: ['Addresses the exact prompt', 'Thesis & argument progression', 'Supporting textual evidence', 'Grammar, syntax & vocabulary', 'Structure & coherence'],
    honestyNote: 'Rubric-based language and writing feedback. Stylistic suggestions are clearly separated from confirmed grammar or prompt-alignment issues.',
    requiresUnitsHint: false,
    supportsMathEngine: false,
  },
  {
    id: 'pakistan_studies',
    label: 'Pakistan Studies',
    domain: 'humanities',
    verificationMode: 'rubric_evidence',
    domainFocus: 'Historical/civic accuracy, relevance to the prompt, chronological clarity, evidence, balanced analysis, and structure.',
    coreChecks: ['Prompt relevance & focus', 'Factual & chronological accuracy', 'Supporting historical/civic evidence', 'Cause–effect & critical analysis', 'Structure & conclusion'],
    honestyNote: 'Rubric-based assessment only. Marksmith does not invent citations or replace verified historical primary sources.',
    requiresUnitsHint: false,
    supportsMathEngine: false,
  },
  {
    id: 'islamiat',
    label: 'Islamiat',
    domain: 'humanities',
    verificationMode: 'rubric_evidence',
    domainFocus: 'Conceptual clarity, relevance to the question, careful representation of foundational texts/context, explanation, and structured reasoning.',
    coreChecks: ['Directness & relevance', 'Accurate contextual framing', 'Clear explanation of principles', 'Appropriate references (never fabricated)', 'Structured conclusion'],
    honestyNote: 'Rubric-based assessment only. Reference authenticity (exact verse/hadith citations) is never guessed or fabricated and is flagged for scholar/teacher review.',
    requiresUnitsHint: false,
    supportsMathEngine: false,
  },
  {
    id: 'history',
    label: 'History',
    domain: 'humanities',
    verificationMode: 'rubric_evidence',
    domainFocus: 'Historical accuracy, evidentiary support, historiography/perspective, causal reasoning, and critical synthesis.',
    coreChecks: ['Addresses the historical question', 'Factual & chronological precision', 'Evidence & source grounding', 'Causal & comparative analysis', 'Structured argument & limitations'],
    honestyNote: 'Rubric-based evaluation. Marksmith never fabricates archival citations or claims originality/plagiarism detection.',
    requiresUnitsHint: false,
    supportsMathEngine: false,
  },
  {
    id: 'other',
    label: 'Other Subjects',
    domain: 'general',
    verificationMode: 'rubric_evidence',
    domainFocus: 'Prompt alignment, conceptual accuracy, logical organization, evidence support, and depth appropriate to the academic level.',
    coreChecks: ['Question alignment', 'Conceptual clarity', 'Supporting reasoning & evidence', 'Organization & completeness', 'Calibrated conclusion'],
    honestyNote: 'Uses an AI-generated proposed framework unless you supply your instructor’s official rubric. Review criteria before marking.',
    requiresUnitsHint: false,
    supportsMathEngine: false,
  },
];

export const ASSESSMENT_TYPES: AssessmentTypeProfile[] = [
  {
    id: 'mathematical_solution',
    label: 'Mathematical solution',
    structureExpectation: 'Ordered symbolic steps leading cleanly from given problem to verified result.',
    recommendedFor: ['math_engineering', 'physical_sciences', 'quant_social'],
    defaultCriteriaFocus: ['Valid transformations', 'First-error accuracy', 'Assumptions', 'Final answer verification'],
  },
  {
    id: 'numerical_problem',
    label: 'Numerical problem',
    structureExpectation: 'Given data, formula selection, substitution, intermediate calculation, units, and final value.',
    recommendedFor: ['math_engineering', 'physical_sciences', 'quant_social'],
    defaultCriteriaFocus: ['Given data & formula', 'Calculation steps', 'Units & significant figures', 'Physical interpretation'],
  },
  {
    id: 'conceptual_explanation',
    label: 'Conceptual explanation',
    structureExpectation: 'Core principle, mechanism or "why", concrete example or link, and clear summary.',
    recommendedFor: ['life_sciences', 'physical_sciences', 'quant_social', 'humanities', 'general'],
    defaultCriteriaFocus: ['Core concept accuracy', 'Causal reasoning', 'Terminology', 'Completeness'],
  },
  {
    id: 'short_answer',
    label: 'Short answer',
    structureExpectation: 'Focused, concise response hitting all essential points asked without filler.',
    recommendedFor: ['life_sciences', 'humanities', 'language', 'general', 'physical_sciences'],
    defaultCriteriaFocus: ['Directness', 'Essential points covered', 'Terminology', 'Precision'],
  },
  {
    id: 'long_written_answer',
    label: 'Long written answer',
    structureExpectation: 'Clear thesis/opening, structured body sections with evidence, analysis, and conclusion.',
    recommendedFor: ['humanities', 'language', 'life_sciences', 'quant_social', 'general'],
    defaultCriteriaFocus: ['Structure & flow', 'Depth of explanation', 'Evidence & examples', 'Balanced conclusion'],
  },
  {
    id: 'proof_derivation',
    label: 'Proof / derivation',
    structureExpectation: 'Explicit premises/assumptions, justified deductive steps, boundary cases, and QED conclusion.',
    recommendedFor: ['math_engineering', 'physical_sciences', 'computing'],
    defaultCriteriaFocus: ['Explicit assumptions', 'Deductive validity', 'Missing leaps/steps', 'Conclusion rigor'],
  },
  {
    id: 'programming_pseudocode',
    label: 'Programming / pseudocode',
    structureExpectation: 'Clear inputs/outputs, step-by-step logic, edge-case handling, and complexity discussion.',
    recommendedFor: ['computing', 'math_engineering'],
    defaultCriteriaFocus: ['Algorithm logic', 'Edge cases', 'Complexity analysis', 'Readability & invariants'],
  },
  {
    id: 'technical_report',
    label: 'Technical report',
    structureExpectation: 'Objective, methodology, technical analysis, results, limitations, and recommendations.',
    recommendedFor: ['math_engineering', 'computing', 'physical_sciences', 'quant_social'],
    defaultCriteriaFocus: ['Methodological clarity', 'Technical accuracy', 'Evidence & results', 'Limitations & trade-offs'],
  },
  {
    id: 'analytical_critical',
    label: 'Analytical / critical answer',
    structureExpectation: 'Clear position, multiple perspectives or evidence evaluation, critique of assumptions, and nuanced synthesis.',
    recommendedFor: ['humanities', 'language', 'quant_social', 'life_sciences', 'general'],
    defaultCriteriaFocus: ['Critical depth', 'Evidence quality', 'Counterarguments / limitations', 'Logical consistency'],
  },
  {
    id: 'laboratory_report',
    label: 'Laboratory report',
    structureExpectation: 'Aim, method/apparatus, data & calculations with units, error analysis, and supported conclusion.',
    recommendedFor: ['physical_sciences', 'life_sciences', 'math_engineering'],
    defaultCriteriaFocus: ['Procedure & aim', 'Data, units & calculations', 'Error / uncertainty analysis', 'Evidence-based conclusion'],
  },
];

export function getAcademicLevel(id: AcademicLevelId): AcademicLevelProfile {
  return ACADEMIC_LEVELS.find((l) => l.id === id) || ACADEMIC_LEVELS[2];
}

export function getSubjectProfile(id: SubjectId): SubjectProfile {
  return SUBJECTS.find((s) => s.id === id) || SUBJECTS[SUBJECTS.length - 1];
}

export function getAssessmentTypeProfile(id: AssessmentTypeId): AssessmentTypeProfile {
  return ASSESSMENT_TYPES.find((t) => t.id === id) || ASSESSMENT_TYPES[0];
}

/**
 * Builds an editable AI-generated proposed rubric adapted to level, subject,
 * and assessment type. Never pretends to be an official university rubric.
 */
export function buildProposedRubric(
  levelId: AcademicLevelId,
  subjectId: SubjectId,
  assessmentTypeId: AssessmentTypeId
): AssessmentRubric {
  const level = getAcademicLevel(levelId);
  const subject = getSubjectProfile(subjectId);
  const assessment = getAssessmentTypeProfile(assessmentTypeId);

  const criteria: RubricCriterion[] = [
    {
      id: 'crit-alignment',
      label: 'Prompt Alignment & Scope',
      description: `Addresses what the question actually asks using ${level.label}-level framing (${assessment.structureExpectation}).`,
      weightLabel: 'Essential',
      source: 'ai_generated',
      requiredAtLevel: levelId,
    },
    {
      id: 'crit-accuracy',
      label: subject.supportsMathEngine ? 'Accuracy, Steps & Units' : 'Conceptual & Factual Accuracy',
      description: `${subject.coreChecks[0]} and ${subject.coreChecks[1] || 'core disciplinary rules'}.`,
      weightLabel: 'Core',
      source: 'ai_generated',
      requiredAtLevel: levelId,
    },
    {
      id: 'crit-reasoning',
      label: 'Reasoning & Missing Steps',
      description: level.reasoningExpectation,
      weightLabel: 'Core',
      source: 'ai_generated',
      requiredAtLevel: levelId,
    },
    {
      id: 'crit-domain',
      label: `${subject.label} Domain Depth`,
      description: subject.coreChecks.slice(2, 4).join('; ') || subject.domainFocus,
      weightLabel: levelId === 'school' ? 'Standard' : 'High',
      source: 'ai_generated',
      requiredAtLevel: levelId,
    },
  ];

  if (levelId === 'undergraduate' || levelId === 'masters') {
    criteria.push({
      id: 'crit-assumptions',
      label: levelId === 'masters' ? 'Methodological Justification & Assumptions' : 'Assumptions & Edge Cases',
      description:
        levelId === 'masters'
          ? 'Makes theoretical assumptions, validity boundaries, and methodological trade-offs explicit.'
          : 'Identifies governing assumptions, boundary conditions, or edge cases relevant to the problem.',
      weightLabel: levelId === 'masters' ? 'Essential' : 'High',
      source: 'ai_generated',
      requiredAtLevel: levelId,
    });
  }

  if (levelId === 'masters' || assessmentTypeId === 'analytical_critical' || assessmentTypeId === 'laboratory_report' || assessmentTypeId === 'technical_report') {
    criteria.push({
      id: 'crit-critique',
      label: 'Critical Evaluation & Limitations',
      description:
        levelId === 'masters'
          ? 'Critically examines evidence quality, limitations, uncertainty, and strength of conclusions without overclaiming.'
          : 'Discusses key limitations, error sources, or counter-considerations tied to evidence.',
      weightLabel: levelId === 'masters' ? 'Essential' : 'High',
      source: 'ai_generated',
      requiredAtLevel: levelId,
    });
  }

  return {
    source: 'ai_generated',
    title: `Proposed ${level.label} ${subject.label} Framework (${assessment.label})`,
    notice:
      'AI-generated proposed assessment framework — not an official school or university marking scheme. Review or edit these criteria before relying on them.',
    criteria,
  };
}
