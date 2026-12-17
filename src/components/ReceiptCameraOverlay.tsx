import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Image as ImageIcon, Loader2, X, Zap, ZapOff } from 'lucide-react';
import {
  Quad,
  croppedSize,
  detectReceiptQuad,
  expandQuad,
  lerpQuad,
  quadDistance,
  scaleQuad,
  warpQuadToRect,
} from '../lib/receiptDetect';

interface ReceiptCameraOverlayProps {
  /** Called with the captured (auto-cropped when a receipt was detected) photo. */
  onCapture: (blob: Blob) => void;
  onClose: () => void;
  /** The X button: the user gave up on scanning (defaults to onClose). */
  onCancel?: () => void;
  /** Camera could not be opened: caller should fall back to the native camera picker. */
  onUnavailable: () => void;
  /** id of the gallery <input type="file"> so the gallery button stays a real user gesture. */
  uploadInputId: string;
  /** id of the native camera <input type="file" capture>, offered when the live camera fails. */
  nativeCameraInputId: string;
}

const DETECT_LONG_SIDE = 220;
const DETECT_INTERVAL_MS = 110;
const SHOW_AFTER_HITS = 2;
const HIDE_AFTER_MISSES = 5;

type TorchTrack = MediaStreamTrack & {
  getCapabilities?: () => { torch?: boolean };
};

export const ReceiptCameraOverlay: React.FC<ReceiptCameraOverlayProps> = ({
  onCapture,
  onClose,
  onCancel,
  onUnavailable,
  uploadInputId,
  nativeCameraInputId,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Detected quad in normalized video coordinates (0..1).
  const targetQuadRef = useRef<Quad | null>(null);
  const shownQuadRef = useRef<Quad | null>(null);
  const hitsRef = useRef(0);
  const missesRef = useRef(0);
  const stableFramesRef = useRef(0);

  const [status, setStatus] = useState<'starting' | 'ready' | 'error'>('starting');
  const [detected, setDetected] = useState(false);
  const [steady, setSteady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);

  const onUnavailableRef = useRef(onUnavailable);
  onUnavailableRef.current = onUnavailable;

  // Start the rear camera.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('getUserMedia unavailable');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0] as TorchTrack | undefined;
        try {
          setTorchSupported(Boolean((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch));
        } catch {
          setTorchSupported(false);
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }
      } catch {
        if (cancelled) return;
        setStatus('error');
        onUnavailableRef.current();
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    };
  }, []);

  // Lock page scroll while the camera is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Detection + drawing loop.
  useEffect(() => {
    if (status !== 'ready') return;
    let raf = 0;
    let lastDetect = 0;

    const detect = () => {
      const video = videoRef.current;
      if (!video || !video.videoWidth) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const scale = DETECT_LONG_SIDE / Math.max(vw, vh);
      const dw = Math.max(16, Math.round(vw * scale));
      const dh = Math.max(16, Math.round(vh * scale));
      let canvas = detectCanvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        detectCanvasRef.current = canvas;
      }
      if (canvas.width !== dw || canvas.height !== dh) {
        canvas.width = dw;
        canvas.height = dh;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, dw, dh);
      const quad = detectReceiptQuad(ctx.getImageData(0, 0, dw, dh));

      if (quad) {
        const norm = scaleQuad(quad, 1 / dw, 1 / dh);
        const prev = targetQuadRef.current;
        const moved = prev ? quadDistance(prev, norm, 1) : 1;
        targetQuadRef.current = prev && moved < 0.08 ? lerpQuad(prev, norm, 0.5) : norm;
        stableFramesRef.current = moved < 0.02 ? stableFramesRef.current + 1 : 0;
        hitsRef.current += 1;
        missesRef.current = 0;
      } else {
        missesRef.current += 1;
        hitsRef.current = 0;
        stableFramesRef.current = 0;
        if (missesRef.current >= HIDE_AFTER_MISSES) targetQuadRef.current = null;
      }

      const isShown =
        targetQuadRef.current !== null && (hitsRef.current >= SHOW_AFTER_HITS || missesRef.current > 0);
      setDetected(isShown);
      setSteady(isShown && stableFramesRef.current >= 4);
    };

    const draw = () => {
      const video = videoRef.current;
      const canvas = overlayRef.current;
      if (!video || !canvas || !video.videoWidth) return;
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      // Map normalized video coords to the object-cover video on screen.
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const s = Math.max(cw / vw, ch / vh);
      const ox = (cw - vw * s) / 2;
      const oy = (ch - vh * s) / 2;

      const target = targetQuadRef.current;
      const showing = target && (hitsRef.current >= SHOW_AFTER_HITS || missesRef.current > 0);
      if (showing && target) {
        shownQuadRef.current = shownQuadRef.current ? lerpQuad(shownQuadRef.current, target, 0.35) : target;
      } else {
        shownQuadRef.current = null;
      }

      const q = shownQuadRef.current;
      if (q) {
        const pts = q.map((p) => ({ x: ox + p.x * vw * s, y: oy + p.y * vh * s }));
        const color = stableFramesRef.current >= 4 ? '52, 211, 153' : '255, 255, 255';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fillStyle = `rgba(${color}, 0.14)`;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = `rgba(${color}, 0.95)`;
        ctx.stroke();
        for (const p of pts) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = `rgb(${color})`;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = 'rgba(0,0,0,0.35)';
          ctx.stroke();
        }
      } else {
        // Guide corners: where to put the receipt.
        const gw = Math.min(cw * 0.7, 320);
        const gh = Math.min(ch * 0.62, gw * 1.6);
        const gx = (cw - gw) / 2;
        const gy = (ch - gh) / 2;
        const L = 26;
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        const corners: [number, number, number, number][] = [
          [gx, gy, 1, 1],
          [gx + gw, gy, -1, 1],
          [gx + gw, gy + gh, -1, -1],
          [gx, gy + gh, 1, -1],
        ];
        for (const [x, y, dx, dy] of corners) {
          ctx.beginPath();
          ctx.moveTo(x + dx * L, y);
          ctx.lineTo(x, y);
          ctx.lineTo(x, y + dy * L);
          ctx.stroke();
        }
      }
    };

    const loop = (ts: number) => {
      if (ts - lastDetect >= DETECT_INTERVAL_MS) {
        lastDetect = ts;
        try {
          detect();
        } catch {
          // keep the camera usable even if a frame fails
        }
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [status]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || isCapturing) return;
    setIsCapturing(true);
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const frame = document.createElement('canvas');
      frame.width = vw;
      frame.height = vh;
      const fctx = frame.getContext('2d', { willReadFrequently: true });
      if (!fctx) throw new Error('Canvas unavailable');
      fctx.drawImage(video, 0, 0, vw, vh);

      let output: HTMLCanvasElement = frame;
      const target = targetQuadRef.current;
      if (target) {
        const quad = expandQuad(scaleQuad(target, vw, vh), 0.02, vw, vh);
        const { width, height } = croppedSize(quad, 1600);
        const pixels = warpQuadToRect(fctx.getImageData(0, 0, vw, vh), quad, width, height);
        const cropped = document.createElement('canvas');
        cropped.width = width;
        cropped.height = height;
        cropped.getContext('2d')?.putImageData(new ImageData(pixels, width, height), 0, 0);
        output = cropped;
      }

      output.toBlob(
        (blob) => {
          setIsCapturing(false);
          if (blob) onCapture(blob);
        },
        'image/jpeg',
        0.92
      );
    } catch {
      setIsCapturing(false);
    }
  }, [isCapturing, onCapture]);

  const hint =
    status === 'starting'
      ? 'Membuka kamera…'
      : status === 'error'
      ? 'Kamera tidak bisa dibuka'
      : steady
      ? 'Struk terdeteksi, siap difoto'
      : detected
      ? 'Tahan sebentar…'
      : 'Arahkan kamera ke struk';

  return createPortal(
    <div className="fixed inset-0 z-[200] bg-black flex flex-col select-none" role="dialog" aria-label="Scan struk">
      <div className="relative flex-1 overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={() => setStatus('ready')}
          className="absolute inset-0 w-full h-full object-cover"
        />
        <canvas ref={overlayRef} className="absolute inset-0 w-full h-full pointer-events-none" />

        {status === 'starting' && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-white/80">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Membuka kamera…</span>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
            <Camera className="w-8 h-8 text-white/70" />
            <p className="text-sm text-white/85">Kamera tidak bisa dibuka di sini. Pakai kamera bawaan HP saja.</p>
            <label
              htmlFor={nativeCameraInputId}
              onClick={onClose}
              className="h-10 px-5 rounded-full bg-white text-black text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Kamera bawaan
            </label>
          </div>
        )}

        {/* Top bar */}
        <div
          className="absolute top-0 inset-x-0 flex items-center justify-between px-4 pb-3 bg-gradient-to-b from-black/60 to-transparent"
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
        >
          <button
            type="button"
            onClick={onCancel || onClose}
            aria-label="Tutup kamera"
            className="w-10 h-10 rounded-full bg-black/40 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <span className="text-sm font-semibold text-white">Scan struk</span>
          {torchSupported ? (
            <button
              type="button"
              onClick={toggleTorch}
              aria-label={torchOn ? 'Matikan flash' : 'Nyalakan flash'}
              className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
                torchOn ? 'bg-white text-black' : 'bg-black/40 text-white'
              }`}
            >
              {torchOn ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}
            </button>
          ) : (
            <span className="w-10 h-10" />
          )}
        </div>

        {/* Hint pill */}
        {status === 'ready' && (
          <div className="absolute bottom-4 inset-x-0 flex justify-center pointer-events-none">
            <span
              className={`px-3.5 h-8 rounded-full text-xs font-semibold flex items-center transition-colors ${
                steady ? 'bg-emerald-400 text-black' : 'bg-black/55 text-white'
              }`}
            >
              {hint}
            </span>
          </div>
        )}
      </div>

      {/* Bottom controls */}
      <div
        className="bg-black px-8 pt-4 grid grid-cols-3 items-center"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)' }}
      >
        <label
          htmlFor={uploadInputId}
          onClick={onClose}
          aria-label="Pilih dari galeri"
          className="justify-self-start w-12 h-12 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
        >
          <ImageIcon className="w-5 h-5" />
        </label>

        <button
          type="button"
          onClick={capture}
          disabled={status !== 'ready' || isCapturing}
          aria-label="Ambil foto struk"
          className="justify-self-center w-[72px] h-[72px] rounded-full border-4 border-white/90 flex items-center justify-center cursor-pointer disabled:opacity-40"
        >
          <span
            className={`w-[56px] h-[56px] rounded-full transition-colors flex items-center justify-center ${
              steady ? 'bg-emerald-400' : 'bg-white'
            }`}
          >
            {isCapturing && <Loader2 className="w-6 h-6 animate-spin text-black" />}
          </span>
        </button>

        <span className="justify-self-end text-[11px] text-white/60 text-right leading-tight w-14">
          {detected ? 'Otomatis dipotong' : ''}
        </span>
      </div>
    </div>,
    document.body
  );
};
