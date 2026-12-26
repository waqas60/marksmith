import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  RotateCw,
  Crop,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  defaultQuad,
  detectPaperCorners,
  loadImage,
  rotateImage90,
  warpAndEnhancePaper,
  type Quad,
} from '../lib/cv';

interface PaperScannerProps {
  onConfirmPage: (croppedDataUrl: string, originalDataUrl: string) => void;
  onCancel: () => void;
  onSkipToManualEntry: () => void;
}

export function PaperScanner({
  onConfirmPage,
  onCancel,
  onSkipToManualEntry,
}: PaperScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cropStageRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectTimerRef = useRef<number | null>(null);

  const [mode, setMode] = useState<'idle' | 'camera' | 'review'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [liveQuad, setLiveQuad] = useState<Quad>(defaultQuad());
  const [liveConfidence, setLiveConfidence] = useState<number>(0);
  const [autoCapture, setAutoCapture] = useState(false);

  const [originalDataUrl, setOriginalDataUrl] = useState<string | null>(null);
  const [croppedDataUrl, setCroppedDataUrl] = useState<string | null>(null);
  const [corners, setCorners] = useState<Quad>(defaultQuad());
  const [detectConfidence, setDetectConfidence] = useState<number>(0);
  const [enhanceContrast, setEnhanceContrast] = useState(true);
  const [adjustingCrop, setAdjustingCrop] = useState(false);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);
  const [processing, setProcessing] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const stopCamera = () => {
    if (detectTimerRef.current) {
      window.clearInterval(detectTimerRef.current);
      detectTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser. Upload a photo or drag and drop an image instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setMode('camera');

      // Attach stream after render
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 40);

      let highConfStreak = 0;
      detectTimerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        const result = detectPaperCorners(video);
        setLiveQuad(result.corners);
        setLiveConfidence(result.confidence);

        if (autoCapture && result.confidence >= 0.84) {
          highConfStreak++;
          if (highConfStreak >= 4) {
            captureFromVideo();
          }
        } else {
          highConfStreak = 0;
        }
      }, 350);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/denied|permission|notallowed/i.test(msg)) {
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser settings, or upload a photo from your device.'
        );
      } else {
        setCameraError(
          'Could not open the camera on this device. Please upload or drag and drop a photo of your page.'
        );
      }
    }
  };

  const processNewImage = async (dataUrl: string) => {
    setProcessing(true);
    setOriginalDataUrl(dataUrl);
    setMode('review');
    setAdjustingCrop(false);
    try {
      const img = await loadImage(dataUrl);
      const detection = detectPaperCorners(img);
      const quad = detection.detected ? detection.corners : defaultQuad();
      setCorners(quad);
      setDetectConfidence(detection.confidence);
      const warped = await warpAndEnhancePaper(dataUrl, quad, enhanceContrast);
      setCroppedDataUrl(warped);
    } catch {
      setCroppedDataUrl(dataUrl);
      setCorners(defaultQuad());
      setDetectConfidence(0);
    } finally {
      setProcessing(false);
    }
  };

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    void processNewImage(dataUrl);
  };

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/.test(file.type)) {
      setCameraError('Please select a PNG, JPEG, or WebP photograph.');
      return;
    }
    setCameraError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        stopCamera();
        void processNewImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRotate = async () => {
    if (!originalDataUrl) return;
    setProcessing(true);
    try {
      const rotated = await rotateImage90(originalDataUrl);
      await processNewImage(rotated);
    } finally {
      setProcessing(false);
    }
  };

  const handleApplyCrop = async (nextQuad?: Quad, nextEnhance?: boolean) => {
    if (!originalDataUrl) return;
    setProcessing(true);
    try {
      const warped = await warpAndEnhancePaper(
        originalDataUrl,
        nextQuad || corners,
        nextEnhance ?? enhanceContrast
      );
      setCroppedDataUrl(warped);
      setAdjustingCrop(false);
    } finally {
      setProcessing(false);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggingCorner === null || !cropStageRef.current) return;
    const rect = cropStageRef.current.getBoundingClientRect();
    const x = Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / rect.height));
    setCorners((prev) => {
      const next = [...prev] as Quad;
      next[draggingCorner] = { x, y };
      return next;
    });
  };

  const handleRetake = () => {
    setOriginalDataUrl(null);
    setCroppedDataUrl(null);
    setAdjustingCrop(false);
    setMode('idle');
  };

  const toPolygonPoints = (q: Quad) =>
    q.map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`).join(' ');

  return (
    <section className="max-w-[58rem] mx-auto pt-4 pb-16">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="hand text-[1.4rem] text-pen">step 1 of 4</p>
          <h1 className="display-heading text-[2.2rem] sm:text-[3rem] leading-[1.02] text-ink">
            Capture your working
          </h1>
          <p className="text-soft mt-2 max-w-[36rem]">
            Nothing uploads automatically. Crop your page cleanly first, then confirm before Marksmith reads it.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onCancel();
          }}
          className="text-[0.94rem] text-soft hover:text-ink underline underline-offset-4 cursor-pointer"
        >
          Cancel
        </button>
      </div>

      {cameraError && (
        <div className="mb-5 p-4 border border-pen/40 bg-pen/8 rounded flex items-start gap-3 text-[0.94rem]">
          <AlertCircle className="w-5 h-5 text-pen shrink-0 mt-0.5" />
          <p className="text-ink">{cameraError}</p>
        </div>
      )}

      {/* IDLE / UPLOAD / CAMERA LAUNCH */}
      {mode === 'idle' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
          className={`paper-sheet p-7 sm:p-12 transition-all ${
            dragOver ? 'ring-2 ring-ink ring-offset-2 ring-offset-desk' : ''
          }`}
        >
          <div className="masking-tape" aria-hidden="true" />
          <div className="max-w-[32rem] mx-auto text-center space-y-5">
            <p className="hand text-[1.7rem] text-pen">
              Place your notebook page flat in good light
            </p>
            <p className="text-soft text-[0.96rem]">
              Use your rear camera on mobile, upload a photo from your gallery, or drop a page image right onto this sheet.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={startCamera}
                className="btn-ink px-6 py-3.5 text-[1rem]"
              >
                <Camera className="w-4 h-4" />
                Open camera
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-outline px-6 py-3.5 text-[1rem]"
              >
                <Upload className="w-4 h-4" />
                Upload photo
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />

            <div className="pt-4 border-t border-dashed border-border">
              <button
                type="button"
                onClick={onSkipToManualEntry}
                className="text-[0.92rem] font-semibold text-ink underline decoration-pen decoration-2 underline-offset-4 hover:opacity-80 cursor-pointer"
              >
                No photo right now? Type your working directly →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LIVE CAMERA PREVIEW */}
      {mode === 'camera' && (
        <div className="index-card p-4 sm:p-5 space-y-4">
          <div className="relative overflow-hidden rounded bg-[#181816] aspect-[4/3] sm:aspect-[16/10]">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="w-full h-full object-cover"
            />

            {/* Live paper boundary outline */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <polygon
                points={toPolygonPoints(liveQuad)}
                fill={liveConfidence >= 0.7 ? 'rgba(67,133,105,0.14)' : 'rgba(217,164,65,0.08)'}
                stroke={liveConfidence >= 0.7 ? '#438569' : '#D9A441'}
                strokeWidth="0.9"
                strokeDasharray={liveConfidence >= 0.7 ? undefined : '2 1.5'}
              />
            </svg>

            <div className="absolute top-3 left-3 px-3 py-1 rounded bg-ink/80 text-paper text-[0.8rem] font-medium">
              {liveConfidence >= 0.7
                ? `Paper detected (${Math.round(liveConfidence * 100)}%)`
                : 'Align all 4 corners inside frame'}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-[0.88rem] text-soft cursor-pointer">
              <input
                type="checkbox"
                checked={autoCapture}
                onChange={(e) => setAutoCapture(e.target.checked)}
                className="accent-ink"
              />
              Auto-capture when steady
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setMode('idle');
                }}
                className="btn-outline px-4 py-2 text-[0.9rem]"
              >
                Back
              </button>
              <button
                type="button"
                onClick={captureFromVideo}
                className="btn-ink px-6 py-2.5 text-[0.98rem]"
              >
                <Camera className="w-4 h-4" />
                Capture page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REVIEW & CROP STAGE */}
      {mode === 'review' && originalDataUrl && (
        <div className="space-y-5">
          {adjustingCrop ? (
            <div className="index-card p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-ink">
                  Drag the 4 corner handles to fit your paper edges
                </p>
                <span className="text-[0.82rem] text-soft">
                  Touch & mouse friendly
                </span>
              </div>

              <div
                ref={cropStageRef}
                onPointerMove={handlePointerMove}
                onPointerUp={() => setDraggingCorner(null)}
                onPointerLeave={() => setDraggingCorner(null)}
                className="relative mx-auto max-w-[38rem] select-none touch-none overflow-hidden rounded border border-border"
              >
                <img
                  src={originalDataUrl}
                  alt="Captured page for cropping"
                  className="block w-full h-auto"
                  draggable={false}
                />
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                >
                  <polygon
                    points={toPolygonPoints(corners)}
                    fill="rgba(67,133,105,0.12)"
                    stroke="#C94B45"
                    strokeWidth="0.9"
                  />
                </svg>
                {corners.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Corner ${idx + 1}`}
                    onPointerDown={(e) => {
                      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                      setDraggingCorner(idx);
                    }}
                    style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-paper border-[3px] border-pen shadow cursor-grab active:cursor-grabbing flex items-center justify-center text-[0.72rem] font-bold text-ink"
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAdjustingCrop(false)}
                  className="btn-outline px-4 py-2 text-[0.9rem]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyCrop()}
                  disabled={processing}
                  className="btn-ink px-5 py-2 text-[0.92rem]"
                >
                  {processing ? 'Applying…' : 'Apply crop'}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="index-card p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[0.8rem] font-semibold uppercase tracking-[0.08em] text-soft">
                    Original capture
                  </span>
                  <span className="text-[0.78rem] text-soft">
                    {detectConfidence >= 0.52
                      ? `Edges detected (${Math.round(detectConfidence * 100)}%)`
                      : 'Manual crop available'}
                  </span>
                </div>
                <img
                  src={originalDataUrl}
                  alt="Original handwritten page"
                  className="w-full max-h-[26rem] object-contain rounded border border-border bg-desk"
                />
              </div>

              <div className="index-card p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[0.8rem] font-semibold uppercase tracking-[0.08em] text-ink">
                    Cropped & cleaned page
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[0.78rem] text-soft cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enhanceContrast}
                      onChange={(e) => {
                        setEnhanceContrast(e.target.checked);
                        void handleApplyCrop(corners, e.target.checked);
                      }}
                      className="accent-ink"
                    />
                    <Sparkles className="w-3 h-3" /> Enhance contrast
                  </label>
                </div>
                {processing ? (
                  <div className="h-[18rem] flex items-center justify-center text-soft text-[0.92rem]">
                    Straightening page…
                  </div>
                ) : (
                  <img
                    src={croppedDataUrl || originalDataUrl}
                    alt="Cropped handwritten page preview"
                    className="w-full max-h-[26rem] object-contain rounded border border-border bg-paper"
                  />
                )}
              </div>
            </div>
          )}

          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleRotate}
                disabled={processing}
                className="btn-outline px-3.5 py-2 text-[0.88rem]"
              >
                <RotateCw className="w-4 h-4" />
                Rotate
              </button>
              <button
                type="button"
                onClick={() => setAdjustingCrop(true)}
                disabled={processing}
                className="btn-outline px-3.5 py-2 text-[0.88rem]"
              >
                <Crop className="w-4 h-4" />
                Adjust crop
              </button>
              <button
                type="button"
                onClick={handleRetake}
                disabled={processing}
                className="btn-outline px-3.5 py-2 text-[0.88rem]"
              >
                <RefreshCw className="w-4 h-4" />
                Retake
              </button>
            </div>

            <button
              type="button"
              disabled={processing}
              onClick={() => onConfirmPage(croppedDataUrl || originalDataUrl, originalDataUrl)}
              className="btn-ink px-6 py-3 text-[1rem] w-full sm:w-auto"
            >
              <CheckCircle2 className="w-4 h-4" />
              Use this page
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
