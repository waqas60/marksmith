import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  RotateCw,
  Crop,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  RefreshCw,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import {
  defaultQuad,
  detectPaperCorners,
  loadImage,
  rotateImage90,
  warpAndEnhancePaper,
  type Quad,
} from '../lib/cv';
import type { CapturedPage } from '../types';

interface MultiPageScannerProps {
  pages: CapturedPage[];
  onChangePages: (pages: CapturedPage[]) => void;
  onConfirmAllPages: () => void;
  onSkipToManual: () => void;
  onBack: () => void;
}

function renumber(list: CapturedPage[]): CapturedPage[] {
  return list.map((p, idx) => ({ ...p, pageNumber: idx + 1 }));
}

export function MultiPageScanner({
  pages,
  onChangePages,
  onConfirmAllPages,
  onSkipToManual,
  onBack,
}: MultiPageScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const cropStageRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(pages[0]?.id || null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [processing, setProcessing] = useState(false);

  // Per-page manual 4-corner crop modal state
  const [croppingPageId, setCroppingPageId] = useState<string | null>(null);
  const [cropQuad, setCropQuad] = useState<Quad>(defaultQuad());
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (!selectedId && pages.length > 0) setSelectedId(pages[0].id);
    if (selectedId && !pages.some((p) => p.id === selectedId)) {
      setSelectedId(pages[0]?.id || null);
    }
  }, [pages, selectedId]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is unavailable in this browser. Upload one or more page images instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 40);
    } catch {
      setCameraError('Could not access camera. Please check permissions or upload images from your device.');
    }
  };

  const addDataUrlAsPage = async (dataUrl: string, replaceId?: string) => {
    setProcessing(true);
    try {
      const img = await loadImage(dataUrl);
      const det = detectPaperCorners(img);
      const quad = det.detected ? det.corners : defaultQuad();
      const cropped = await warpAndEnhancePaper(dataUrl, quad, true);

      if (replaceId) {
        onChangePages(
          pages.map((p) =>
            p.id === replaceId
              ? { ...p, originalDataUrl: dataUrl, croppedDataUrl: cropped, detectConfidence: det.confidence, enhanced: true }
              : p
          )
        );
        setSelectedId(replaceId);
      } else {
        const newPage: CapturedPage = {
          id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber: pages.length + 1,
          originalDataUrl: dataUrl,
          croppedDataUrl: cropped,
          detectConfidence: det.confidence,
          enhanced: true,
        };
        const updated = renumber([...pages, newPage]);
        onChangePages(updated);
        setSelectedId(newPage.id);
      }
    } finally {
      setProcessing(false);
    }
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.92);
    void addDataUrlAsPage(url);
  };

  const handleFiles = async (fileList: FileList | null, replaceId?: string) => {
    if (!fileList || fileList.length === 0) return;
    setCameraError(null);
    const valid = Array.from(fileList).filter((f) => /^image\/(png|jpeg|jpg|webp)$/.test(f.type));
    if (valid.length === 0) {
      setCameraError('Please select PNG, JPEG, or WebP images.');
      return;
    }

    const slotsLeft = replaceId ? 1 : Math.max(0, 8 - pages.length);
    const chosen = valid.slice(0, slotsLeft);

    setProcessing(true);
    try {
      let next = [...pages];
      for (const file of chosen) {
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

        if (replaceId) {
          next = next.map((p) =>
            p.id === replaceId
              ? { ...p, originalDataUrl: dataUrl, croppedDataUrl: cropped, detectConfidence: det.confidence, enhanced: true }
              : p
          );
          setSelectedId(replaceId);
        } else {
          const newPage: CapturedPage = {
            id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            pageNumber: next.length + 1,
            originalDataUrl: dataUrl,
            croppedDataUrl: cropped,
            detectConfidence: det.confidence,
            enhanced: true,
          };
          next.push(newPage);
          setSelectedId(newPage.id);
        }
      }
      onChangePages(renumber(next));
    } finally {
      setProcessing(false);
      setReplaceTargetId(null);
    }
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    const next = [...pages];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangePages(renumber(next));
  };

  const removePage = (id: string) => {
    onChangePages(renumber(pages.filter((p) => p.id !== id)));
  };

  const rotatePage = async (page: CapturedPage) => {
    setProcessing(true);
    try {
      const rotOrig = await rotateImage90(page.originalDataUrl);
      const rotCrop = await rotateImage90(page.croppedDataUrl);
      onChangePages(
        pages.map((p) =>
          p.id === page.id ? { ...p, originalDataUrl: rotOrig, croppedDataUrl: rotCrop } : p
        )
      );
    } finally {
      setProcessing(false);
    }
  };

  const toggleEnhance = async (page: CapturedPage) => {
    setProcessing(true);
    try {
      const nextEnhanced = !page.enhanced;
      const updated = await warpAndEnhancePaper(page.originalDataUrl, defaultQuad(), nextEnhanced);
      onChangePages(
        pages.map((p) =>
          p.id === page.id ? { ...p, enhanced: nextEnhanced, croppedDataUrl: updated } : p
        )
      );
    } finally {
      setProcessing(false);
    }
  };

  const openCrop = async (page: CapturedPage) => {
    const img = await loadImage(page.originalDataUrl);
    const det = detectPaperCorners(img);
    setCropQuad(det.detected ? det.corners : defaultQuad());
    setCroppingPageId(page.id);
  };

  const applyManualCrop = async () => {
    const target = pages.find((p) => p.id === croppingPageId);
    if (!target) return;
    setProcessing(true);
    try {
      const warped = await warpAndEnhancePaper(target.originalDataUrl, cropQuad, target.enhanced);
      onChangePages(
        pages.map((p) => (p.id === target.id ? { ...p, croppedDataUrl: warped } : p))
      );
      setCroppingPageId(null);
    } finally {
      setProcessing(false);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggingCorner === null || !cropStageRef.current) return;
    const rect = cropStageRef.current.getBoundingClientRect();
    const x = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setCropQuad((prev) => {
      const next = [...prev] as Quad;
      next[draggingCorner] = { x, y };
      return next;
    });
  };

  const selectedPage = pages.find((p) => p.id === selectedId) || pages[0] || null;
  const croppingPage = pages.find((p) => p.id === croppingPageId) || null;

  return (
    <section className="studio-fade max-w-[74rem] mx-auto pt-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
        <div>
          <p className="mono text-[0.74rem] uppercase tracking-[0.12em] text-olive mb-1.5">
            Step 2 of 4 · Multi-page capture
          </p>
          <h1 className="editorial text-[2.1rem] sm:text-[2.7rem] text-ink leading-[1.08]">
            Add your handwritten pages
          </h1>
          <p className="text-olive mt-2 max-w-[42rem]">
            Capture or upload up to 8 pages in reading order. Rotate, crop, reorder, or replace individual pages before Marksmith reads them.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onBack();
          }}
          className="text-[0.88rem] text-olive hover:text-ink underline underline-offset-4 cursor-pointer"
        >
          ← Back to setup
        </button>
      </div>

      {cameraError && (
        <div className="mb-5 p-3.5 rounded border border-red/40 bg-red/8 text-[0.9rem] flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red shrink-0 mt-0.5" />
          <p>{cameraError}</p>
        </div>
      )}

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          if (replaceTargetId) void handleFiles(e.target.files, replaceTargetId);
          e.target.value = '';
        }}
      />

      {/* Camera modal/panel */}
      {cameraOpen && (
        <div className="studio-sheet p-4 sm:p-5 mb-6 space-y-4">
          <div className="relative overflow-hidden rounded bg-[#181816] aspect-[4/3] sm:aspect-[16/9] max-h-[28rem]">
            <video ref={videoRef} playsInline muted autoPlay className="w-full h-full object-cover" />
            <div className="absolute top-3 left-3 px-3 py-1 rounded bg-ink/80 text-surface text-[0.78rem] mono">
              Manual capture · {pages.length}/8 pages added
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={stopCamera} className="ms-btn-secondary px-4 py-2">
              Done with camera
            </button>
            <button
              type="button"
              disabled={pages.length >= 8 || processing}
              onClick={captureFromCamera}
              className="ms-btn-primary px-5 py-2.5"
            >
              <Camera className="w-4 h-4" />
              Capture page {pages.length + 1}
            </button>
          </div>
        </div>
      )}

      {/* Manual 4-corner crop studio */}
      {croppingPage && (
        <div className="studio-sheet p-5 mb-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-ink">
              Adjust crop — Page {croppingPage.pageNumber}
            </h2>
            <span className="text-[0.8rem] text-olive">Drag corners 1–4</span>
          </div>
          <div
            ref={cropStageRef}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDraggingCorner(null)}
            onPointerLeave={() => setDraggingCorner(null)}
            className="relative mx-auto max-w-[34rem] select-none touch-none overflow-hidden rounded border border-border"
          >
            <img
              src={croppingPage.originalDataUrl}
              alt={`Page ${croppingPage.pageNumber} crop preview`}
              className="block w-full h-auto"
              draggable={false}
            />
            <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polygon
                points={cropQuad.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                fill="rgba(70,122,97,0.12)"
                stroke="#BE554D"
                strokeWidth="0.9"
              />
            </svg>
            {cropQuad.map((p, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Corner ${idx + 1}`}
                onPointerDown={(e) => {
                  (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  setDraggingCorner(idx);
                }}
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-surface border-[3px] border-red shadow text-[0.72rem] font-bold text-ink cursor-grab"
              >
                {idx + 1}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => setCroppingPageId(null)} className="ms-btn-secondary px-4 py-2">
              Cancel
            </button>
            <button type="button" disabled={processing} onClick={() => void applyManualCrop()} className="ms-btn-primary px-5 py-2">
              {processing ? 'Cropping…' : 'Apply crop'}
            </button>
          </div>
        </div>
      )}

      {/* Main layout: Drop/add bar + ordered page list + large preview */}
      <div className="grid gap-6 desk:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)] items-start">
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`studio-panel p-5 space-y-3 transition-colors ${
              dragOver ? 'border-ink bg-surface' : ''
            }`}
          >
            <p className="font-semibold text-ink text-[0.94rem]">
              Add pages ({pages.length} / 8)
            </p>
            <p className="text-[0.83rem] text-olive">
              Drop images here, pick multiple files from your device, or use your camera manually.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                disabled={pages.length >= 8}
                onClick={startCamera}
                className="ms-btn-primary px-4 py-2 text-[0.86rem]"
              >
                <Camera className="w-3.5 h-3.5" />
                Camera
              </button>
              <button
                type="button"
                disabled={pages.length >= 8}
                onClick={() => fileInputRef.current?.click()}
                className="ms-btn-secondary px-4 py-2 text-[0.86rem]"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload images
              </button>
            </div>
          </div>

          {/* Ordered pages queue */}
          {pages.length > 0 && (
            <div className="studio-panel divide-y divide-border overflow-hidden">
              {pages.map((p, idx) => (
                <div
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`p-3 flex items-center gap-3 cursor-pointer transition-colors ${
                    selectedPage?.id === p.id ? 'bg-paper' : 'hover:bg-paper/50'
                  }`}
                >
                  <img
                    src={p.croppedDataUrl}
                    alt={`Thumbnail page ${p.pageNumber}`}
                    className="w-12 h-16 object-cover rounded border border-border bg-paper shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[0.88rem] text-ink">
                      Page {p.pageNumber}
                    </p>
                    <p className="mono text-[0.7rem] text-olive">
                      {p.detectConfidence >= 0.52 ? 'Edges detected' : 'Manual crop ready'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePage(idx, -1)}
                      aria-label={`Move page ${p.pageNumber} up`}
                      className="p-1.5 text-olive hover:text-ink disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      onClick={() => movePage(idx, 1)}
                      aria-label={`Move page ${p.pageNumber} down`}
                      className="p-1.5 text-olive hover:text-ink disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePage(p.id)}
                      aria-label={`Remove page ${p.pageNumber}`}
                      className="p-1.5 text-olive hover:text-red cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={onSkipToManual}
            className="text-[0.86rem] text-olive hover:text-ink underline underline-offset-4 cursor-pointer"
          >
            Prefer to type or paste your answer directly? Skip image upload →
          </button>
        </div>

        {/* Selected page full preview & per-page controls */}
        <div className="studio-sheet p-5 min-h-[24rem] flex flex-col">
          {selectedPage ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-border">
                <span className="mono text-[0.74rem] uppercase tracking-[0.1em] text-ink font-medium">
                  Inspecting Page {selectedPage.pageNumber} of {pages.length}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void rotatePage(selectedPage)}
                    className="ms-btn-secondary px-2.5 py-1.5 text-[0.8rem]"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> Rotate
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void openCrop(selectedPage)}
                    className="ms-btn-secondary px-2.5 py-1.5 text-[0.8rem]"
                  >
                    <Crop className="w-3.5 h-3.5" /> Crop
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void toggleEnhance(selectedPage)}
                    className="ms-btn-secondary px-2.5 py-1.5 text-[0.8rem]"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> {selectedPage.enhanced ? 'Contrast on' : 'Contrast off'}
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => {
                      setReplaceTargetId(selectedPage.id);
                      replaceInputRef.current?.click();
                    }}
                    className="ms-btn-secondary px-2.5 py-1.5 text-[0.8rem]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Replace
                  </button>
                </div>
              </div>

              <div className="flex-1 flex items-center justify-center bg-paper rounded border border-border p-3">
                <img
                  src={selectedPage.croppedDataUrl}
                  alt={`Preview of page ${selectedPage.pageNumber}`}
                  className="max-h-[30rem] w-auto object-contain rounded"
                />
              </div>

              <div className="mt-5 pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
                <span className="text-[0.82rem] text-olive">
                  Confirm reading order before extracting text.
                </span>
                <button
                  type="button"
                  disabled={processing || pages.length === 0}
                  onClick={() => {
                    stopCamera();
                    onConfirmAllPages();
                  }}
                  className="ms-btn-primary px-6 py-2.5"
                >
                  Use {pages.length} {pages.length === 1 ? 'page' : 'pages'} & review
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2">
              <p className="editorial text-[1.4rem] text-ink">No pages captured yet</p>
              <p className="text-[0.88rem] text-olive max-w-[24rem]">
                Add one or more photos of your handwritten work, derivations, code, or essays. Each page stays visible throughout marking.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
