import { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, Upload } from 'lucide-react';
import { defaultQuad, detectPaperCorners, loadImage, warpAndEnhancePaper } from './lib/cv';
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

type View = 'home' | 'setup' | 'scan' | 'review' | 'workspace';

const FALLBACK_CATALOG: AcademicCatalog = {
  levels: [
    { id: 'school', label: 'School', shortLabel: 'School', audience: 'Grades 6–10 / O-Level / Matriculation', depthStandard: 'Clear definitions, foundational concepts, accurate basic calculations, and straightforward explanations.', terminologyExpectation: 'Use accurate core vocabulary.', reasoningExpectation: 'Show each main step clearly.', minimumRecommendedWords: 20, evaluationChecklist: [] },
    { id: 'college', label: 'College / Intermediate', shortLabel: 'College', audience: 'FSc / A-Level / Higher Secondary', depthStandard: 'Structured answers, multi-step numerical work, formula selection, and clear conceptual linkage.', terminologyExpectation: 'Use standard disciplinary terminology and SI units.', reasoningExpectation: 'Justify why each formula or law applies.', minimumRecommendedWords: 50, evaluationChecklist: [] },
    { id: 'undergraduate', label: 'Undergraduate', shortLabel: 'Undergrad', audience: 'BS / BSc / BE / BA University Coursework', depthStandard: 'Rigorous problem solving, formal proofs, algorithms, complexity, lab reasoning, and technical depth.', terminologyExpectation: 'Use formal notation and explicit assumptions.', reasoningExpectation: 'Connect transformations and claims to principles or evidence.', minimumRecommendedWords: 90, evaluationChecklist: [] },
    { id: 'masters', label: "Master's / Postgraduate", shortLabel: "Master's", audience: 'MS / MPhil / MSc / Graduate Research & Seminars', depthStandard: 'Methodological justification, critical evaluation, explicit assumptions, limitations, and evidence-based synthesis.', terminologyExpectation: 'Graduate-level precision and nuance.', reasoningExpectation: 'Critically evaluate trade-offs, limitations, and uncertainty.', minimumRecommendedWords: 140, evaluationChecklist: [] },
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

  const [submissionId, setSubmissionId] = useState('');
  const [academicLevel, setAcademicLevel] = useState<AcademicLevelId>('undergraduate');
  const [subject, setSubject] = useState<SubjectId>('other');
  const [assessmentType, setAssessmentType] = useState<AssessmentTypeId>('conceptual_explanation');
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
  const quickUploadRef = useRef<HTMLInputElement | null>(null);
  const [uploadingQuick, setUploadingQuick] = useState(false);

  const handleQuickPhotoUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const valid = Array.from(fileList).filter((f) => /^image\/(png|jpeg|jpg|webp)$/.test(f.type));
    if (valid.length === 0) {
      setErrorBanner('Please select PNG, JPEG, or WebP images.');
      return;
    }
    setErrorBanner(null);
    setUploadingQuick(true);
    try {
      const added: CapturedPage[] = [];
      for (const file of valid.slice(0, 8)) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        const img = await loadImage(dataUrl);
        const det = detectPaperCorners(img);
        const quad = det.detected ? det.corners : defaultQuad();
        const cropped = await warpAndEnhancePaper(dataUrl, quad, true);
        added.push({
          id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber: added.length + 1,
          originalDataUrl: dataUrl,
          croppedDataUrl: cropped,
          detectConfidence: det.confidence,
          enhanced: true,
        });
      }
      setSubmissionId(`sub-${Date.now()}`);
      setPages(added);
      setView('scan');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrorBanner('Could not load the selected photo. Please try another PNG, JPEG, or WebP image.');
    } finally {
      setUploadingQuick(false);
    }
  };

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
      // handled on evaluate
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
    <div className="mx-auto flex min-h-dvh w-full max-w-[72rem] flex-col px-5 sm:px-8">
      <div className="-mx-5 sm:-mx-8">
        <StudioHeader
          activeView={view}
          onGoHome={() => {
            setView('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onStartMarking={resetAndStartSetup}
        />
      </div>

      <main className="flex-1 pb-20">
        {errorBanner && (
          <div className="mt-4 p-3.5 rounded border border-red/40 bg-red/10 text-[0.92rem] text-ink">
            {errorBanner}
          </div>
        )}

        {/* HOMEPAGE — Faithfully matching https://ardent-warbler-386.convex.site/ layout */}
        {view === 'home' && (
          <>
            {/* 1. EXPRESSIVE EDITORIAL HERO */}
            <section className="pt-6 sm:pt-9">
              <div className="relative">
                <h1 className="display-heading relative text-[clamp(2.8rem,7.8vw,5.8rem)] leading-[0.94] text-ink">
                  <span className="block">Know where your</span>
                  <span className="block mt-1">
                    thinking{' '}
                    <span className="relative inline-block">
                      <span className="swipe">goes wrong.</span>
                      <span
                        aria-hidden="true"
                        className="hidden desk:inline-flex items-center gap-1.5 ml-3 align-middle whitespace-nowrap pointer-events-none"
                      >
                        <svg viewBox="0 0 64 28" fill="none" className="w-11 h-5 text-red shrink-0 translate-y-1">
                          <path d="M60 4C44 17 24 21 6 19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                          <path d="M14 13L5 19L13 25" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span className="hand tracking-normal text-[1.75rem] text-red -rotate-3 leading-[0.98] inline-block">
                          school to
                          <br />
                          master’s
                        </span>
                      </span>
                    </span>
                  </span>
                </h1>
              </div>

              <div className="mt-7 desk:mt-9 grid grid-cols-1 items-end gap-x-12 gap-y-7 desk:grid-cols-[minmax(0,1fr)_auto]">
                <p className="max-w-[35rem] text-[1.08rem] sm:text-[1.2rem] leading-[1.52] text-ink">
                  Upload your handwritten work. Marksmith checks your answers step by step, highlights what’s correct, catches mistakes, and{' '}
                  <strong className="font-semibold">
                    shows you exactly what’s missing.
                  </strong>
                </p>

                <div className="flex flex-col items-start gap-2.5">
                  <div className="flex flex-wrap items-center gap-5 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={resetAndStartSetup}
                      className="ms-btn-primary px-6 py-4 text-[1.05rem] w-full sm:w-auto"
                    >
                      <span aria-hidden="true" className="w-3 h-3 rounded-full bg-red shrink-0" />
                      Mark my work
                    </button>
                    <a
                      href="#make"
                      className="text-[1.05rem] font-semibold text-ink underline decoration-red decoration-[2.5px] underline-offset-[6px] hover:opacity-80"
                    >
                      or bring your pages
                    </a>
                  </div>
                  <p className="hand text-[1.5rem] text-red -rotate-2 sm:ml-6">
                    no sign-up. Urdu & English tutor built in.
                  </p>
                </div>
              </div>
            </section>

            {/* 2. RULED NOTEBOOK MARKING SHOWCASE (matching reference centerpiece) */}
            <section className="mt-12 sm:mt-14" aria-label="Annotated academic answer preview">
              <div className="flex flex-wrap items-center gap-3 mb-6">
                <a href="#make" className="ms-btn-secondary px-4 py-2 text-[0.94rem]">
                  Bring my own pages
                </a>
                <p className="text-[0.95rem] text-olive">
                  Here’s how Marksmith annotates university-level work. Hover or click any mark to inspect it.
                </p>
              </div>
              <HeroComposition />
            </section>

            {/* 3. BRING YOUR OWN PAGES (#make) — works for any subject or course */}
            <section
              id="make"
              className="mt-20 sm:mt-24 max-w-[46rem]"
            >
              <div className="min-w-0">
                <h2 className="display-heading text-[2rem] sm:text-[2.6rem] leading-[1.05] text-ink">
                  Bring your own pages
                </h2>
                <p className="text-olive mt-2.5 max-w-[38rem]">
                  Works for any subject or course. Pick your academic level, paste the question, and attach multiple photographed pages or type your work directly.
                </p>

                <div className="paper-sheet mt-6 p-6 sm:pl-20 sm:pr-7 pt-8 pb-7">
                  <div className="tape" aria-hidden="true" />

                  <div className="space-y-4">
                    {/* Level selector pills */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {catalog.levels.map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setAcademicLevel(lvl.id)}
                          className={`px-2.5 py-2 rounded-[10px_13px_11px_12px] text-[0.84rem] font-semibold border transition-colors cursor-pointer ${
                            academicLevel === lvl.id
                              ? 'bg-ink text-surface border-ink'
                              : 'bg-surface/90 text-ink border-line hover:border-ink'
                          }`}
                        >
                          {lvl.shortLabel}
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={4}
                      value={questionText}
                      onChange={(e) => setQuestionText(e.target.value)}
                      placeholder="Optional: paste the question here, or upload your handwritten page below and let Marksmith read it..."
                      className="type w-full bg-transparent text-[0.96rem] leading-[var(--rule)] text-ink placeholder:text-pencil focus:outline-none resize-y"
                    />

                    {/* Direct photo upload & camera actions right on the homepage */}
                    <div className="pt-2 border-t border-dashed border-rule flex flex-wrap items-center gap-3">
                      <input
                        ref={quickUploadRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleQuickPhotoUpload(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={uploadingQuick}
                        onClick={() => quickUploadRef.current?.click()}
                        className="ms-btn-primary px-5 py-2.5 text-[0.94rem]"
                      >
                        <Upload className="w-4 h-4" />
                        {uploadingQuick ? 'Opening photo…' : 'Upload photo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSubmissionId(`sub-${Date.now()}`);
                          setView('scan');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="ms-btn-secondary px-5 py-2.5 text-[0.94rem]"
                      >
                        <Camera className="w-4 h-4" />
                        Open camera
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmissionId(`sub-${Date.now()}`);
                      setView('scan');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="ms-btn-secondary px-5 py-2.5 text-[0.94rem]"
                  >
                    Manage pages
                  </button>
                  <button
                    type="button"
                    disabled={questionText.trim().length < 5}
                    onClick={() => void handleContinueManual()}
                    className="text-[0.95rem] font-semibold text-ink underline decoration-red decoration-2 underline-offset-[5px] disabled:opacity-40 cursor-pointer bg-transparent border-0 p-0"
                  >
                    No photos? Type directly instead
                  </button>
                </div>
              </div>
            </section>

            {/* 4. YOUR RECENT SUBMISSIONS (Yellow sticky notes matching reference) */}
            {saved.length > 0 && (
              <section className="mt-20 sm:mt-24">
                <h2 className="display-heading text-[2rem] sm:text-[2.4rem] text-ink">
                  Your submissions
                </h2>
                <p className="text-olive mt-1.5">
                  Saved privately in this browser only. No sign-up required.
                </p>

                <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 desk:grid-cols-4 gap-4">
                  {saved.map((s, idx) => (
                    <div
                      key={s.id}
                      className="sticky-note p-4 rounded-sm flex flex-col justify-between min-h-[9.5rem]"
                      style={{ transform: `rotate(${idx % 2 === 0 ? '-1.4deg' : '1.2deg'})` }}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenSaved(s)}
                        className="text-left bg-transparent border-0 p-0 cursor-pointer flex-1"
                      >
                        <p className="font-bold text-ink text-[0.95rem] leading-snug line-clamp-2">
                          {s.title}
                        </p>
                        <p className="hand text-[1.25rem] text-red mt-2">
                          {s.academicLevelLabel} · {s.subjectLabel}
                        </p>
                      </button>
                      <div className="flex items-center justify-between pt-2 text-[0.76rem] text-olive">
                        <span>{s.createdAt} · {s.pagesCount}p</span>
                        <button
                          type="button"
                          onClick={() => setSaved(deleteSavedSubmission(s.id))}
                          aria-label={`Delete ${s.title}`}
                          className="hover:text-red cursor-pointer bg-transparent border-0 p-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 5. HOW IT MARKS YOU (2-column numbered list matching reference) */}
            <section id="how-it-works" className="mt-20 sm:mt-24">
              <h2 className="display-heading text-[2rem] sm:text-[2.6rem] leading-[1.05] text-ink">
                How it marks your work
              </h2>
              <p className="text-olive mt-2.5 max-w-[42rem]">
                A Grade 8 short answer and an MPhil derivation should never share one flat checklist. Here’s how Marksmith marks seriously.
              </p>

              <ol className="mt-9 grid gap-x-12 gap-y-8 desk:grid-cols-2">
                {[
                  {
                    num: '1',
                    title: 'Adapted to your academic level',
                    body: 'School focuses on foundations, College on derivations and units, Undergraduate on rigor and edge cases, and Master’s on methodology, assumptions, limitations, and evidence quality.',
                  },
                  {
                    num: '2',
                    title: 'Every verified mark gets checked by code',
                    body: 'Supported algebraic and differentiation steps are checked deterministically. Anything outside the checker—like integration or formal proofs—is marked Needs review, never guessed wrong.',
                  },
                  {
                    num: '3',
                    title: 'Official or clearly labeled AI rubric',
                    body: 'Paste your instructor’s official rubric to follow it verbatim. Without one, Marksmith proposes an editable framework clearly labeled as AI-generated.',
                  },
                  {
                    num: '4',
                    title: 'Multi-page academic submissions',
                    body: 'Capture or upload up to 8 pages in order. Rotate, manually crop, reorder, or replace individual pages while keeping your originals visible during marking.',
                  },
                  {
                    num: '5',
                    title: 'Revise with an Urdu or English teacher',
                    body: 'Every flagged point opens a focused tutor in simple Pakistani Urdu or Academic English. It asks one question at a time instead of handing over the complete answer.',
                  },
                  {
                    num: '6',
                    title: 'What gets kept',
                    body: 'Submission history stays in your browser. Marksmith stores no raw audio. Enabling live NEU urdu-realtime-1 beta voice asks for explicit consent because the free beta may record and review conversations under NEU’s terms.',
                  },
                ].map((item) => (
                  <li key={item.num} className="flex items-start gap-4">
                    <span className="hand text-[2.3rem] text-red leading-none w-7 shrink-0 pt-0.5">
                      {item.num}
                    </span>
                    <div>
                      <h3 className="font-bold text-[1.06rem] text-ink leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-olive text-[0.95rem] mt-1 leading-relaxed">
                        {item.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}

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

        {view === 'scan' && (
          <MultiPageScanner
            pages={pages}
            onChangePages={setPages}
            onConfirmAllPages={() => void handleConfirmAllPages()}
            onSkipToManual={() => void handleContinueManual()}
            onBack={() => setView('setup')}
          />
        )}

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
    </div>
  );
}
