import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Layers,
  ShieldCheck,
  BookOpenCheck,
  Trash2,
  Check,
} from 'lucide-react';
import {
  evaluateSubmission,
  extractPages,
  fetchCatalog,
  fetchHealth,
  proposeRubric,
} from './lib/api';
import {
  deleteSavedSubmission,
  loadSavedSubmissions,
  saveSubmissionLocally,
} from './lib/storage';
import type {
  AcademicAssessmentResult,
  AcademicCatalog,
  AcademicLevelId,
  AppliedRevision,
  AssessmentRubric,
  AssessmentTypeId,
  CapturedPage,
  ExtractedItem,
  SavedSubmission,
  ServerCapabilities,
  SubjectId,
} from './types';
import { StudioHeader } from './components/StudioHeader';
import { HeroComposition } from './components/HeroComposition';
import { SubmissionSetup } from './components/SubmissionSetup';
import { MultiPageScanner } from './components/MultiPageScanner';
import { AssessmentReview } from './components/AssessmentReview';
import { AcademicWorkspace } from './components/AcademicWorkspace';
import { MarksmithLogo } from './components/MarksmithLogo';

type View = 'home' | 'setup' | 'scan' | 'review' | 'workspace';

const FALLBACK_CATALOG: AcademicCatalog = {
  levels: [
    {
      id: 'school',
      label: 'School',
      shortLabel: 'School',
      audience: 'Grades 6–10 / O-Level / Matriculation',
      depthStandard: 'Clear definitions, foundational concepts, accurate basic calculations, and straightforward explanations.',
      terminologyExpectation: 'Use accurate core vocabulary.',
      reasoningExpectation: 'Show each main step clearly.',
      minimumRecommendedWords: 20,
      evaluationChecklist: [],
    },
    {
      id: 'college',
      label: 'College / Intermediate',
      shortLabel: 'College',
      audience: 'FSc / A-Level / Higher Secondary',
      depthStandard: 'Structured answers, multi-step numerical work, formula selection, and clear conceptual linkage.',
      terminologyExpectation: 'Use standard disciplinary terminology and SI units.',
      reasoningExpectation: 'Justify why each formula or law applies.',
      minimumRecommendedWords: 50,
      evaluationChecklist: [],
    },
    {
      id: 'undergraduate',
      label: 'Undergraduate',
      shortLabel: 'Undergrad',
      audience: 'BS / BSc / BE / BA University Coursework',
      depthStandard: 'Rigorous problem solving, formal proofs, algorithms, complexity, lab reasoning, and technical depth.',
      terminologyExpectation: 'Use formal notation and explicit assumptions.',
      reasoningExpectation: 'Connect transformations and claims to principles or evidence.',
      minimumRecommendedWords: 90,
      evaluationChecklist: [],
    },
    {
      id: 'masters',
      label: "Master's / Postgraduate",
      shortLabel: "Master's",
      audience: 'MS / MPhil / MSc / Graduate Research & Seminars',
      depthStandard: 'Methodological justification, critical evaluation, explicit assumptions, limitations, and evidence-based synthesis.',
      terminologyExpectation: 'Graduate-level precision and nuance.',
      reasoningExpectation: 'Critically evaluate trade-offs, limitations, and uncertainty.',
      minimumRecommendedWords: 140,
      evaluationChecklist: [],
    },
  ],
  subjects: [
    { id: 'mathematics', label: 'Mathematics', domain: 'math_engineering', verificationMode: 'hybrid_deterministic', domainFocus: 'Symbolic equivalence, transformations, proofs, and assumptions.', coreChecks: ['Algebraic equivalence', 'Formula & sign accuracy', 'Assumptions', 'Logical rigor'], honestyNote: 'Hybrid deterministic + rubric review.', requiresUnitsHint: false, supportsMathEngine: true },
    { id: 'physics', label: 'Physics', domain: 'physical_sciences', verificationMode: 'hybrid_deterministic', domainFocus: 'Laws, units, derivations, and interpretation.', coreChecks: ['Governing laws', 'Algebraic steps', 'Units', 'Assumptions'], honestyNote: 'Hybrid deterministic + rubric review.', requiresUnitsHint: true, supportsMathEngine: true },
    { id: 'chemistry', label: 'Chemistry', domain: 'physical_sciences', verificationMode: 'hybrid_deterministic', domainFocus: 'Stoichiometry, equations, units, and mechanisms.', coreChecks: ['Balanced equations', 'Calculations', 'Units', 'Reaction conditions'], honestyNote: 'Hybrid deterministic + rubric review.', requiresUnitsHint: true, supportsMathEngine: true },
    { id: 'biology', label: 'Biology', domain: 'life_sciences', verificationMode: 'rubric_evidence', domainFocus: 'Terminology, processes, and structure–function links.', coreChecks: ['Terminology', 'Mechanisms', 'Relationships', 'Completeness'], honestyNote: 'Rubric & evidence based.', requiresUnitsHint: false, supportsMathEngine: false },
    { id: 'computer_science', label: 'Computer Science', domain: 'computing', verificationMode: 'rubric_evidence', domainFocus: 'Algorithms, logic, edge cases, and complexity.', coreChecks: ['Algorithm logic', 'Edge cases', 'Complexity', 'Code clarity'], honestyNote: 'Rubric & evidence based.', requiresUnitsHint: false, supportsMathEngine: false },
    { id: 'electrical_engineering', label: 'Electrical Engineering', domain: 'math_engineering', verificationMode: 'hybrid_deterministic', domainFocus: 'Circuit laws, transforms, units, and design assumptions.', coreChecks: ['Circuit laws', 'Sign conventions', 'Units', 'Assumptions'], honestyNote: 'Hybrid deterministic + rubric review.', requiresUnitsHint: true, supportsMathEngine: true },
    { id: 'mechanical_engineering', label: 'Mechanical Engineering', domain: 'math_engineering', verificationMode: 'hybrid_deterministic', domainFocus: 'Conservation equations, units, boundary conditions.', coreChecks: ['Governing equations', 'Units', 'Boundary conditions', 'Derivations'], honestyNote: 'Hybrid deterministic + rubric review.', requiresUnitsHint: true, supportsMathEngine: true },
    { id: 'statistics', label: 'Statistics', domain: 'quant_social', verificationMode: 'hybrid_deterministic', domainFocus: 'Tests, calculations, assumptions, and interpretation.', coreChecks: ['Test selection', 'Calculations', 'Assumptions', 'Interpretation'], honestyNote: 'Hybrid deterministic + rubric review.', requiresUnitsHint: false, supportsMathEngine: true },
    { id: 'economics', label: 'Economics', domain: 'quant_social', verificationMode: 'hybrid_deterministic', domainFocus: 'Models, elasticities, assumptions, and policy analysis.', coreChecks: ['Model accuracy', 'Calculations', 'Assumptions', 'Analytical conclusion'], honestyNote: 'Hybrid deterministic + rubric review.', requiresUnitsHint: false, supportsMathEngine: true },
    { id: 'english', label: 'English', domain: 'language', verificationMode: 'rubric_evidence', domainFocus: 'Comprehension, argument, grammar, and expression.', coreChecks: ['Prompt alignment', 'Argument', 'Evidence', 'Grammar & clarity'], honestyNote: 'Rubric & evidence based.', requiresUnitsHint: false, supportsMathEngine: false },
    { id: 'pakistan_studies', label: 'Pakistan Studies', domain: 'humanities', verificationMode: 'rubric_evidence', domainFocus: 'Historical/civic accuracy, evidence, and analysis.', coreChecks: ['Relevance', 'Accuracy', 'Evidence', 'Cause & effect'], honestyNote: 'Rubric & evidence based.', requiresUnitsHint: false, supportsMathEngine: false },
    { id: 'islamiat', label: 'Islamiat', domain: 'humanities', verificationMode: 'rubric_evidence', domainFocus: 'Clarity, context, accurate framing, and structure.', coreChecks: ['Relevance', 'Contextual framing', 'Explanation', 'Careful references'], honestyNote: 'Rubric & evidence based; citations never fabricated.', requiresUnitsHint: false, supportsMathEngine: false },
    { id: 'history', label: 'History', domain: 'humanities', verificationMode: 'rubric_evidence', domainFocus: 'Accuracy, chronology, evidence, and critical synthesis.', coreChecks: ['Prompt focus', 'Chronology', 'Evidence', 'Causal analysis'], honestyNote: 'Rubric & evidence based.', requiresUnitsHint: false, supportsMathEngine: false },
    { id: 'other', label: 'Other Subjects', domain: 'general', verificationMode: 'rubric_evidence', domainFocus: 'Alignment, accuracy, evidence, and academic depth.', coreChecks: ['Prompt alignment', 'Clarity', 'Reasoning', 'Conclusion'], honestyNote: 'Uses proposed or instructor-supplied rubric.', requiresUnitsHint: false, supportsMathEngine: false },
  ],
  assessmentTypes: [
    { id: 'mathematical_solution', label: 'Mathematical solution', structureExpectation: 'Ordered symbolic steps.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'numerical_problem', label: 'Numerical problem', structureExpectation: 'Given data, formula, substitution, units.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'conceptual_explanation', label: 'Conceptual explanation', structureExpectation: 'Principle, mechanism, example.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'short_answer', label: 'Short answer', structureExpectation: 'Focused and concise response.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'long_written_answer', label: 'Long written answer', structureExpectation: 'Structured argument and conclusion.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'proof_derivation', label: 'Proof / derivation', structureExpectation: 'Assumptions and deductive steps.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'programming_pseudocode', label: 'Programming / pseudocode', structureExpectation: 'Logic, edge cases, complexity.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'technical_report', label: 'Technical report', structureExpectation: 'Method, analysis, limitations.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'analytical_critical', label: 'Analytical / critical answer', structureExpectation: 'Evidence evaluation and synthesis.', recommendedFor: [], defaultCriteriaFocus: [] },
    { id: 'laboratory_report', label: 'Laboratory report', structureExpectation: 'Data, units, error analysis, conclusion.', recommendedFor: [], defaultCriteriaFocus: [] },
  ],
};

const DEFAULT_DISCLOSURE =
  'Before enabling live microphone audio with NEU urdu-realtime-1: NEU’s free beta may record conversations, and its team may review recordings and transcripts according to NEU’s published terms. Marksmith does not store raw audio on its servers. Typed Urdu and English tutoring are always available.';

export default function App() {
  const [view, setView] = useState<View>('home');
  const [catalog, setCatalog] = useState<AcademicCatalog>(FALLBACK_CATALOG);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [disclosure, setDisclosure] = useState(DEFAULT_DISCLOSURE);
  const [saved, setSaved] = useState<SavedSubmission[]>([]);

  // Active submission state
  const [submissionId, setSubmissionId] = useState('');
  const [academicLevel, setAcademicLevel] = useState<AcademicLevelId>('undergraduate');
  const [subject, setSubject] = useState<SubjectId>('mathematics');
  const [assessmentType, setAssessmentType] = useState<AssessmentTypeId>('proof_derivation');
  const [questionText, setQuestionText] = useState('');
  const [officialRubricText, setOfficialRubricText] = useState('');

  const [pages, setPages] = useState<CapturedPage[]>([]);
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [rubric, setRubric] = useState<AssessmentRubric>({
    source: 'ai_generated',
    title: 'Proposed Assessment Framework',
    notice: 'AI-generated proposed framework — review before relying on it.',
    criteria: [],
  });
  const [needsReview, setNeedsReview] = useState(false);
  const [reviewReason, setReviewReason] = useState<string | undefined>(undefined);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [assessment, setAssessment] = useState<AcademicAssessmentResult | null>(null);
  const [appliedRevisions, setAppliedRevisions] = useState<AppliedRevision[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    setSaved(loadSavedSubmissions());
    fetchHealth()
      .then((h) => {
        setCapabilities(h.capabilities);
        if (h.disclosure) setDisclosure(h.disclosure);
      })
      .catch(() => {});
    fetchCatalog()
      .then((c) => {
        if (c.levels?.length) setCatalog(c);
      })
      .catch(() => {});
  }, []);

  const resetAndStartSetup = () => {
    setSubmissionId(`sub-${Date.now()}`);
    setPages([]);
    setItems([]);
    setExtractionError(null);
    setErrorBanner(null);
    setAssessment(null);
    setAppliedRevisions([]);
    setView('setup');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const loadProposedRubric = async () => {
    const r = await proposeRubric({
      academicLevel,
      subject,
      assessmentType,
      questionText,
      officialRubricText,
    });
    setRubric(r);
    return r;
  };

  const handleContinueManual = async () => {
    setErrorBanner(null);
    setPages([]);
    setExtractionError(null);
    setNeedsReview(false);
    setReviewReason(undefined);
    try {
      await loadProposedRubric();
    } catch {
      // Fallback handled on evaluate
    }
    setItems([
      {
        id: 'item-1',
        pageNumber: 1,
        originalText: '',
        normalizedExpression: '',
        confidence: 1,
        kind:
          assessmentType === 'programming_pseudocode'
            ? 'code_block'
            : assessmentType === 'mathematical_solution' || assessmentType === 'numerical_problem'
            ? 'math_step'
            : 'text_paragraph',
      },
    ]);
    setView('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmAllPages = async () => {
    setErrorBanner(null);
    setExtractionError(null);
    setIsExtracting(true);
    setView('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    try {
      await loadProposedRubric();
      const res = await extractPages({
        pages: pages.map((p) => ({
          id: p.id,
          pageNumber: p.pageNumber,
          imageDataUrl: p.croppedDataUrl,
        })),
        academicLevel,
        subject,
        assessmentType,
        questionText,
      });
      if (!questionText.trim() && res.questionText) setQuestionText(res.questionText);
      setItems(res.items);
      setNeedsReview(res.needsStudentReview);
      setReviewReason(res.reviewReason);
    } catch (err) {
      setExtractionError(
        err instanceof Error
          ? err.message
          : 'Automatic extraction failed. You can transcribe your pages manually beside the images below.'
      );
      setNeedsReview(true);
      if (items.length === 0) {
        setItems(
          pages.map((p, idx) => ({
            id: `manual-p${p.pageNumber}-${idx + 1}`,
            pageNumber: p.pageNumber,
            originalText: '',
            normalizedExpression: '',
            confidence: 1,
            kind: 'text_paragraph',
          }))
        );
      }
    } finally {
      setIsExtracting(false);
    }
  };

  const handleEvaluate = async () => {
    const cleaned = items
      .filter((i) => i.originalText.trim().length > 0)
      .map((i) => ({
        ...i,
        originalText: i.originalText.trim(),
        normalizedExpression: (i.normalizedExpression || i.originalText).trim(),
      }));
    if (cleaned.length === 0) return;

    setIsEvaluating(true);
    setErrorBanner(null);
    try {
      const result = await evaluateSubmission({
        academicLevel,
        subject,
        assessmentType,
        questionText: questionText.trim(),
        officialRubricText: officialRubricText.trim() || undefined,
        rubric: rubric.criteria.length > 0 ? rubric : undefined,
        items: cleaned,
      });
      setAssessment(result);
      setAppliedRevisions([]);
      const id = submissionId || `sub-${Date.now()}`;
      setSubmissionId(id);
      const entry: SavedSubmission = {
        id,
        title: questionText.trim(),
        createdAt: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        academicLevelLabel: result.academicLevel.label,
        subjectLabel: result.subject.label,
        assessmentTypeLabel: result.assessmentType.label,
        pagesCount: Math.max(1, pages.length),
        summaryLine: result.summary.summaryLine,
        revisionsCount: 0,
        assessment: result,
        items: cleaned,
        appliedRevisions: [],
      };
      setSaved(saveSubmissionLocally(entry));
      setView('workspace');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to evaluate submission.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleApplyRevision = (rev: AppliedRevision) => {
    if (!assessment) return;
    const next = [...appliedRevisions.filter((r) => r.findingId !== rev.findingId), rev];
    setAppliedRevisions(next);
    const updated = saved.find((s) => s.id === submissionId);
    if (updated) {
      setSaved(
        saveSubmissionLocally({
          ...updated,
          revisionsCount: next.length,
          appliedRevisions: next,
        })
      );
    }
  };

  const handleOpenSaved = (s: SavedSubmission) => {
    setSubmissionId(s.id);
    setQuestionText(s.title);
    setPages([]);
    setItems(s.items);
    setAssessment(s.assessment);
    setAppliedRevisions(s.appliedRevisions);
    setView('workspace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <StudioHeader
        activeView={view}
        onGoHome={() => {
          setView('home');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onStartMarking={resetAndStartSetup}
      />

      <main className="flex-1 px-5 sm:px-8">
        {errorBanner && (
          <div className="max-w-[76rem] mx-auto mt-4 p-3.5 rounded border border-red/40 bg-red/8 text-[0.9rem] text-ink">
            {errorBanner}
          </div>
        )}

        {/* LANDING PAGE — Original Marksmith Academic Marking Studio */}
        {view === 'home' && (
          <div className="max-w-[78rem] mx-auto">
            {/* 1. Asymmetric Academic Studio Hero */}
            <section className="pt-10 sm:pt-16 pb-16 sm:pb-24 grid grid-cols-1 gap-10 sm:gap-12 desk:grid-cols-[minmax(0,0.92fr)_minmax(0,1.18fr)] items-center">
              <div className="space-y-6 min-w-0">
                <p className="mono text-[0.74rem] uppercase tracking-[0.14em] text-olive">
                  School · College · Undergraduate · Master’s
                </p>

                <h1 className="editorial text-[clamp(2.65rem,5.4vw,4.35rem)] leading-[1.03] text-ink">
                  Good answers deserve more than a score.
                </h1>

                <p className="text-[1.04rem] sm:text-[1.12rem] text-olive leading-[1.6] max-w-[33rem]">
                  Bring your handwritten work. Discover what you understand, what you missed, and where your reasoning needs another look — from school science to postgraduate derivations.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={resetAndStartSetup}
                    className="ms-btn-primary px-6 py-3.5 text-[0.98rem] w-full sm:w-auto"
                  >
                    Mark my work
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#how-it-works"
                    className="ms-btn-secondary px-5 py-3.5 text-[0.95rem] w-full sm:w-auto"
                  >
                    Explore Marksmith
                  </a>
                </div>

                <div className="pt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.82rem] text-olive">
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-green" /> Multi-page submissions
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-green" /> Evidence-linked feedback
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-green" /> Urdu & English tutor
                  </span>
                </div>
              </div>

              <HeroComposition />
            </section>

            {/* 2. How it works */}
            <section id="how-it-works" className="py-16 sm:py-20 border-t border-border">
              <div className="max-w-[44rem] mb-10">
                <p className="mono text-[0.72rem] uppercase tracking-[0.12em] text-olive mb-2">
                  The workflow
                </p>
                <h2 className="editorial text-[2rem] sm:text-[2.6rem] text-ink leading-[1.08]">
                  One coherent academic marking studio.
                </h2>
              </div>

              <div className="grid gap-6 sm:grid-cols-2 desk:grid-cols-4">
                {[
                  {
                    step: '01',
                    title: 'Set level, subject & prompt',
                    body: 'Choose School, College, Undergraduate, or Master’s alongside your subject, assessment type, question, and optional instructor rubric.',
                  },
                  {
                    step: '02',
                    title: 'Capture multiple pages',
                    body: 'Photograph or upload ordered pages. Rotate, crop, reorder, or replace any page manually while keeping originals visible.',
                  },
                  {
                    step: '03',
                    title: 'Verify text & rubric',
                    body: 'Inspect extracted equations, paragraphs, or code and review every criterion before marking begins. Uncertain lines stay flagged.',
                  },
                  {
                    step: '04',
                    title: 'Mark, understand & revise',
                    body: 'Read inline annotations beside your actual pages, ask the Urdu or English tutor about one gap, and recheck your revision.',
                  },
                ].map((s) => (
                  <div key={s.step} className="studio-panel p-5 space-y-2.5">
                    <span className="mono text-[0.76rem] font-semibold text-red">{s.step}</span>
                    <h3 className="font-bold text-[1rem] text-ink leading-snug">{s.title}</h3>
                    <p className="text-[0.88rem] text-olive leading-relaxed">{s.body}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* 3. What we mark (All 14 subjects with honest verification capabilities) */}
            <section id="what-we-mark" className="py-16 sm:py-20 border-t border-border">
              <div className="grid gap-10 desk:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)] items-start">
                <div className="space-y-4">
                  <p className="mono text-[0.72rem] uppercase tracking-[0.12em] text-olive">
                    Subject coverage & honesty
                  </p>
                  <h2 className="editorial text-[2rem] sm:text-[2.6rem] text-ink leading-[1.08]">
                    Tailored evaluation across disciplines.
                  </h2>
                  <p className="text-olive text-[0.96rem] leading-relaxed">
                    Every subject uses its own evaluation focus — units and conservation laws in engineering, edge cases and complexity in computer science, evidence and argument rigor in humanities. Where automatic certainty is not possible, Marksmith says so clearly.
                  </p>
                  <div className="pt-2 space-y-2 text-[0.82rem]">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-green" />
                      <span className="text-ink font-medium">Hybrid deterministic + rubric</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-olive" />
                      <span className="text-ink font-medium">Rubric & evidence based (no false certainty)</span>
                    </div>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {catalog.subjects.map((sub) => (
                    <div
                      key={sub.id}
                      className="p-4 rounded border border-border bg-surface flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-semibold text-[0.94rem] text-ink">{sub.label}</h3>
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            sub.verificationMode === 'hybrid_deterministic' ? 'bg-green' : 'bg-olive'
                          }`}
                          title={
                            sub.verificationMode === 'hybrid_deterministic'
                              ? 'Hybrid deterministic + rubric'
                              : 'Rubric & evidence based'
                          }
                        />
                      </div>
                      <p className="text-[0.8rem] text-olive leading-snug">{sub.domainFocus}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* 4. For students: Academic levels depth comparison */}
            <section id="for-students" className="py-16 sm:py-20 border-t border-border">
              <div className="max-w-[46rem] mb-10">
                <p className="mono text-[0.72rem] uppercase tracking-[0.12em] text-olive mb-2">
                  Depth adapts to your degree
                </p>
                <h2 className="editorial text-[2rem] sm:text-[2.6rem] text-ink leading-[1.08]">
                  Not the same checklist for Grade 8 and an MPhil thesis.
                </h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 desk:grid-cols-4">
                {catalog.levels.map((lvl) => (
                  <article key={lvl.id} className="studio-sheet p-5 space-y-3">
                    <div>
                      <span className="mono text-[0.68rem] uppercase tracking-[0.09em] text-olive">
                        {lvl.audience}
                      </span>
                      <h3 className="editorial text-[1.45rem] text-ink mt-1 leading-tight">
                        {lvl.label}
                      </h3>
                    </div>
                    <p className="text-[0.86rem] text-ink/85 leading-relaxed">
                      {lvl.depthStandard}
                    </p>
                    <p className="text-[0.8rem] text-olive border-t border-border pt-2.5 leading-snug">
                      {lvl.reasoningExpectation}
                    </p>
                  </article>
                ))}
              </div>
            </section>

            {/* 5. Recent local submissions archive */}
            {saved.length > 0 && (
              <section className="py-14 border-t border-border space-y-5">
                <div>
                  <h2 className="editorial text-[1.8rem] text-ink">Your recent submissions</h2>
                  <p className="text-[0.88rem] text-olive">
                    Stored locally in this browser only. No account required.
                  </p>
                </div>

                <div className="studio-panel divide-y divide-border overflow-hidden">
                  {saved.map((s) => (
                    <div
                      key={s.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-paper/60 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenSaved(s)}
                        className="text-left min-w-0 flex-1 bg-transparent border-0 p-0 cursor-pointer"
                      >
                        <p className="font-semibold text-[0.94rem] text-ink truncate">
                          {s.title}
                        </p>
                        <p className="mono text-[0.72rem] text-olive mt-0.5">
                          {s.academicLevelLabel} · {s.subjectLabel} · {s.assessmentTypeLabel} · {s.pagesCount}p · {s.createdAt}
                        </p>
                      </button>

                      <div className="flex items-center gap-3">
                        <span className="text-[0.8rem] text-olive hidden sm:inline">
                          {s.revisionsCount > 0 ? `${s.revisionsCount} revised` : 'Reviewed'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSaved(deleteSavedSubmission(s.id))}
                          aria-label={`Delete ${s.title}`}
                          className="text-olive hover:text-red cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 6. Trust & Readiness CTA */}
            <section className="py-16 border-t border-border">
              <div className="studio-sheet p-7 sm:p-10 grid gap-8 desk:grid-cols-[minmax(0,1.2fr)_auto] items-center">
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-4 text-[0.82rem] text-olive">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-green" /> Evidence-traced claims
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-olive" /> Official or labeled AI rubric
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <BookOpenCheck className="w-4 h-4 text-olive" /> Zero fabricated citations
                    </span>
                  </div>
                  <h2 className="editorial text-[1.95rem] sm:text-[2.4rem] text-ink leading-[1.08]">
                    Bring a real page from your notebook, lab, or seminar.
                  </h2>
                  <p className="text-[0.9rem] text-olive">
                    {capabilities?.geminiHandwritingExtraction
                      ? 'Gemini extraction and analysis are active on the server.'
                      : 'Deterministic math checks, rubric planning, multi-page cropping, and typed Urdu/English tutoring work now. Add GEMINI_API_KEY in .env for automatic photo OCR and semantic depth.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={resetAndStartSetup}
                  className="ms-btn-primary px-7 py-3.5 text-[1rem] shrink-0"
                >
                  Mark my work
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>
          </div>
        )}

        {/* STEP 1: SETUP */}
        {view === 'setup' && (
          <SubmissionSetup
            catalog={catalog}
            academicLevel={academicLevel}
            subject={subject}
            assessmentType={assessmentType}
            questionText={questionText}
            officialRubricText={officialRubricText}
            onChangeLevel={setAcademicLevel}
            onChangeSubject={setSubject}
            onChangeAssessmentType={setAssessmentType}
            onChangeQuestion={setQuestionText}
            onChangeOfficialRubric={setOfficialRubricText}
            onContinueToPages={() => {
              setView('scan');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onContinueManual={() => void handleContinueManual()}
            onCancel={() => setView('home')}
          />
        )}

        {/* STEP 2: MULTI-PAGE SCANNER */}
        {view === 'scan' && (
          <MultiPageScanner
            pages={pages}
            onChangePages={setPages}
            onConfirmAllPages={() => void handleConfirmAllPages()}
            onSkipToManual={() => void handleContinueManual()}
            onBack={() => setView('setup')}
          />
        )}

        {/* STEP 3: REVIEW & RUBRIC */}
        {view === 'review' && (
          <AssessmentReview
            pages={pages}
            questionText={questionText}
            items={items}
            rubric={rubric}
            needsReview={needsReview}
            reviewReason={reviewReason}
            extractionError={extractionError}
            isExtracting={isExtracting}
            isEvaluating={isEvaluating}
            onChangeQuestion={setQuestionText}
            onChangeItems={setItems}
            onChangeRubric={setRubric}
            onEvaluate={() => void handleEvaluate()}
            onBack={() => (pages.length > 0 ? setView('scan') : setView('setup'))}
          />
        )}

        {/* STEP 4: 3-PART ACADEMIC MARKING WORKSPACE */}
        {view === 'workspace' && assessment && (
          <AcademicWorkspace
            pages={pages}
            assessment={assessment}
            appliedRevisions={appliedRevisions}
            disclosureText={disclosure}
            onApplyRevision={handleApplyRevision}
            onEditSubmission={() => setView('review')}
            onStartNew={resetAndStartSetup}
          />
        )}
      </main>

      <footer className="no-print border-t border-border py-8 px-5 sm:px-8 mt-8">
        <div className="max-w-[78rem] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[0.82rem] text-olive">
          <div className="flex items-center gap-2.5">
            <MarksmithLogo className="w-5 h-5" />
            <span>
              <strong className="text-ink">Marksmith</strong> — Academic Marking Studio. No raw audio stored; local browser history only.
            </span>
          </div>
          <p className="text-[0.78rem]">
            Live voice uses consent-gated NEU <code className="mono">urdu-realtime-1</code> beta when configured, with typed Urdu & English tutoring always available.
          </p>
        </div>
      </footer>
    </div>
  );
}
