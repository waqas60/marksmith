import { ArrowRight, BookOpen, ShieldCheck, FileText } from 'lucide-react';
import type {
  AcademicCatalog,
  AcademicLevelId,
  AssessmentTypeId,
  SubjectId,
} from '../types';

interface SubmissionSetupProps {
  catalog: AcademicCatalog;
  academicLevel: AcademicLevelId;
  subject: SubjectId;
  assessmentType: AssessmentTypeId;
  questionText: string;
  officialRubricText: string;
  onChangeLevel: (id: AcademicLevelId) => void;
  onChangeSubject: (id: SubjectId) => void;
  onChangeAssessmentType: (id: AssessmentTypeId) => void;
  onChangeQuestion: (text: string) => void;
  onChangeOfficialRubric: (text: string) => void;
  onContinueToPages: () => void;
  onContinueManual: () => void;
  onCancel: () => void;
}

export function SubmissionSetup({
  catalog,
  academicLevel,
  subject,
  assessmentType,
  questionText,
  officialRubricText,
  onChangeLevel,
  onChangeSubject,
  onChangeAssessmentType,
  onChangeQuestion,
  onChangeOfficialRubric,
  onContinueToPages,
  onContinueManual,
  onCancel,
}: SubmissionSetupProps) {
  const activeLevel = catalog.levels.find((l) => l.id === academicLevel) || catalog.levels[2];
  const activeSubject = catalog.subjects.find((s) => s.id === subject) || catalog.subjects[0];
  const activeType =
    catalog.assessmentTypes.find((t) => t.id === assessmentType) || catalog.assessmentTypes[0];

  const canProceed = questionText.trim().length >= 5;

  return (
    <section className="studio-fade max-w-[70rem] mx-auto pt-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <p className="mono text-[0.74rem] uppercase tracking-[0.12em] text-olive mb-1.5">
            Step 1 of 4 · Assessment setup
          </p>
          <h1 className="editorial text-[2.1rem] sm:text-[2.7rem] text-ink leading-[1.08]">
            Set the academic standard
          </h1>
          <p className="text-olive mt-2 max-w-[42rem]">
            Marksmith adapts its rubric, expected depth, terminology, and marking rigor to your level, subject, and assessment format.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="text-[0.88rem] text-olive hover:text-ink underline underline-offset-4 cursor-pointer"
        >
          Cancel
        </button>
      </div>

      <div className="grid gap-7 desk:grid-cols-[minmax(0,1.45fr)_minmax(0,0.85fr)] items-start">
        <div className="studio-sheet p-6 sm:p-8 space-y-7">
          <div className="tape" aria-hidden="true" />
          {/* 1. Academic Level */}
          <div>
            <label className="block mono text-[0.72rem] uppercase tracking-[0.1em] text-olive mb-3">
              1. Academic level
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {catalog.levels.map((lvl) => {
                const active = lvl.id === academicLevel;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => onChangeLevel(lvl.id)}
                    className={`p-3 rounded text-left border transition-all cursor-pointer ${
                      active
                        ? 'bg-ink text-surface border-ink'
                        : 'bg-paper/60 text-ink border-border hover:border-ink'
                    }`}
                  >
                    <span className="block font-semibold text-[0.9rem] leading-tight">
                      {lvl.shortLabel}
                    </span>
                    <span
                      className={`block text-[0.72rem] mt-1 leading-tight ${
                        active ? 'text-surface/75' : 'text-olive'
                      }`}
                    >
                      {lvl.id === 'school'
                        ? 'Foundations'
                        : lvl.id === 'college'
                        ? 'Derivations'
                        : lvl.id === 'undergraduate'
                        ? 'Rigorous analysis'
                        : 'Critical & research'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Subject & Assessment Type */}
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="setup-subject" className="block mono text-[0.72rem] uppercase tracking-[0.1em] text-olive mb-2">
                2. Subject
              </label>
              <select
                id="setup-subject"
                value={subject}
                onChange={(e) => onChangeSubject(e.target.value as SubjectId)}
                className="w-full px-3.5 py-2.5 bg-paper border border-border rounded text-[0.95rem] text-ink focus:outline-none focus:border-ink"
              >
                {catalog.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="setup-type" className="block mono text-[0.72rem] uppercase tracking-[0.1em] text-olive mb-2">
                3. Assessment type
              </label>
              <select
                id="setup-type"
                value={assessmentType}
                onChange={(e) => onChangeAssessmentType(e.target.value as AssessmentTypeId)}
                className="w-full px-3.5 py-2.5 bg-paper border border-border rounded text-[0.95rem] text-ink focus:outline-none focus:border-ink"
              >
                {catalog.assessmentTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3. Original Question / Instructions */}
          <div>
            <label htmlFor="setup-question" className="block mono text-[0.72rem] uppercase tracking-[0.1em] text-olive mb-2">
              4. Original question or assessment instructions *
            </label>
            <textarea
              id="setup-question"
              rows={3}
              value={questionText}
              onChange={(e) => onChangeQuestion(e.target.value)}
              placeholder="Paste or type the exact prompt, derivation requirement, or problem statement so Marksmith checks whether your answer actually addresses what was asked."
              className="w-full px-3.5 py-2.5 bg-paper border border-border rounded text-[0.94rem] text-ink focus:outline-none focus:border-ink resize-y"
            />
          </div>

          {/* 4. Optional Teacher Rubric */}
          <div>
            <label htmlFor="setup-rubric" className="flex items-center justify-between gap-2 mono text-[0.72rem] uppercase tracking-[0.1em] text-olive mb-2">
              <span>5. Official marking rubric / scheme (optional)</span>
              <span className="normal-case font-sans text-[0.76rem]">Leave blank for proposed framework</span>
            </label>
            <textarea
              id="setup-rubric"
              rows={3}
              value={officialRubricText}
              onChange={(e) => onChangeOfficialRubric(e.target.value)}
              placeholder="One criterion per line, e.g.&#10;- States governing assumptions explicitly&#10;- Preserves units across every intermediate step&#10;- Evaluates experimental limitations"
              className="w-full px-3.5 py-2.5 bg-paper border border-border rounded text-[0.9rem] text-ink focus:outline-none focus:border-ink resize-y"
            />
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3 justify-between border-t border-border">
            <button
              type="button"
              disabled={!canProceed}
              onClick={onContinueManual}
              className="ms-btn-secondary px-5 py-2.5"
            >
              <FileText className="w-4 h-4" />
              Enter text / code directly
            </button>

            <button
              type="button"
              disabled={!canProceed}
              onClick={onContinueToPages}
              className="ms-btn-primary px-6 py-3"
            >
              Continue to page capture
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {!canProceed && (
            <p className="text-[0.8rem] text-red">
              Enter the question or instructions above (at least 5 characters) to continue.
            </p>
          )}
        </div>

        {/* Live Examiner Calibration Card */}
        <aside className="studio-panel p-6 space-y-5">
          <div>
            <div className="flex items-center gap-2 text-olive mono text-[0.7rem] uppercase tracking-[0.1em] mb-1">
              <BookOpen className="w-3.5 h-3.5" />
              Examiner calibration
            </div>
            <h2 className="editorial text-[1.4rem] text-ink leading-tight">
              {activeLevel.label} · {activeSubject.label}
            </h2>
            <p className="text-[0.84rem] text-olive mt-0.5">{activeLevel.audience}</p>
          </div>

          <div className="space-y-3 text-[0.88rem]">
            <div>
              <span className="block mono text-[0.68rem] uppercase tracking-[0.08em] text-olive">
                Depth standard
              </span>
              <p className="text-ink/90 mt-0.5 leading-snug">{activeLevel.depthStandard}</p>
            </div>

            <div>
              <span className="block mono text-[0.68rem] uppercase tracking-[0.08em] text-olive">
                Assessment structure ({activeType.label})
              </span>
              <p className="text-ink/90 mt-0.5 leading-snug">{activeType.structureExpectation}</p>
            </div>

            <div>
              <span className="block mono text-[0.68rem] uppercase tracking-[0.08em] text-olive mb-1">
                Domain checks
              </span>
              <ul className="space-y-1 text-ink/85 text-[0.84rem]">
                {activeSubject.coreChecks.map((check) => (
                  <li key={check} className="flex items-start gap-2">
                    <span className="text-green font-bold">·</span>
                    <span>{check}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="p-3.5 rounded bg-paper border border-border text-[0.8rem] space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-ink">
              <ShieldCheck className="w-4 h-4 text-green shrink-0" />
              <span>
                {activeSubject.verificationMode === 'hybrid_deterministic'
                  ? 'Hybrid deterministic + rubric mode'
                  : 'Evidence & rubric assessment mode'}
              </span>
            </div>
            <p className="text-olive leading-snug">{activeSubject.honestyNote}</p>
          </div>

          <p className="text-[0.76rem] text-olive">
            {officialRubricText.trim()
              ? 'Rubric source: instructor-supplied official criteria.'
              : 'Rubric source: AI-generated proposed framework (you will review it before marking).'}
          </p>
        </aside>
      </div>
    </section>
  );
}
