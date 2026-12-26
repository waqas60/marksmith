import { ArrowRight, FileText } from 'lucide-react';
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
  questionText,
  officialRubricText,
  onChangeQuestion,
  onChangeOfficialRubric,
  onContinueToPages,
  onContinueManual,
  onCancel,
}: SubmissionSetupProps) {
  const canProceedManual = questionText.trim().length >= 5;

  return (
    <section className="studio-fade max-w-[48rem] mx-auto pt-8 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <p className="mono text-[0.74rem] uppercase tracking-[0.12em] text-olive">
          Step 1 of 4 · Upload & instructions
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="text-[0.88rem] text-olive hover:text-ink underline underline-offset-4 cursor-pointer bg-transparent border-0 p-0"
        >
          Cancel
        </button>
      </div>

      <div className="studio-sheet p-6 sm:p-8 space-y-6">
        <div className="tape" aria-hidden="true" />

        <div>
          <label htmlFor="setup-question" className="block mono text-[0.72rem] uppercase tracking-[0.1em] text-olive mb-2">
            Question or instructions (optional if on photo)
          </label>
          <textarea
            id="setup-question"
            rows={4}
            value={questionText}
            onChange={(e) => onChangeQuestion(e.target.value)}
            placeholder="Paste or type the question here — or leave blank and upload a photo of your page."
            className="w-full px-3.5 py-2.5 bg-paper border border-border rounded text-[0.95rem] text-ink focus:outline-none focus:border-ink resize-y"
          />
        </div>

        <div>
          <label htmlFor="setup-rubric" className="block mono text-[0.72rem] uppercase tracking-[0.1em] text-olive mb-2">
            Marking rubric / scheme (optional)
          </label>
          <textarea
            id="setup-rubric"
            rows={3}
            value={officialRubricText}
            onChange={(e) => onChangeOfficialRubric(e.target.value)}
            placeholder="One criterion per line, if your teacher gave you a rubric..."
            className="w-full px-3.5 py-2.5 bg-paper border border-border rounded text-[0.9rem] text-ink focus:outline-none focus:border-ink resize-y"
          />
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3 justify-between border-t border-border">
          <button
            type="button"
            disabled={!canProceedManual}
            onClick={onContinueManual}
            className="ms-btn-secondary px-5 py-2.5"
          >
            <FileText className="w-4 h-4" />
            Type answer directly
          </button>

          <button
            type="button"
            onClick={onContinueToPages}
            className="ms-btn-primary px-6 py-3"
          >
            Upload photo / open camera
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {!canProceedManual && (
          <p className="text-[0.8rem] text-olive">
            You can upload photos right away. Type the question above only if you want to enter your answer without a photo.
          </p>
        )}
      </div>
    </section>
  );
}
