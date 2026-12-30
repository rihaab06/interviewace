import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Square, Camera, AlertCircle, Sparkles } from 'lucide-react';
import {
  analyzeFaceFrame,
  initializeOnnxSession,
  resetFacialTrackerState,
  InferenceResult,
  BoundingBox,
} from '../utils/onnxRunner';
import { FrameSample } from '../utils/sessionAnalytics';

interface LiveSessionViewProps {
  onEndSession: (samples: FrameSample[]) => void;
}

const CATEGORY_COLORS = {
  'Engaged / Neutral': 'text-emerald-400 bg-emerald-950/60 border-emerald-800',
  'Nervous / Uncertain': 'text-amber-400 bg-amber-950/60 border-amber-800',
  'Disengaged': 'text-indigo-400 bg-indigo-950/60 border-indigo-800',
  'Face Not Detected': 'text-rose-400 bg-rose-950/60 border-rose-800',
};

const DISCLAIMER_TEXT =
  'Facial reaction signal – from our own trained model, a heuristic proxy for delivery, not an emotion or psychological assessment.';

export const LiveSessionView: React.FC<LiveSessionViewProps> = ({ onEndSession }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [streamActive, setStreamActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Telemetry & current prediction
  const [currentResult, setCurrentResult] = useState<InferenceResult | null>(null);
  const [faceDetected, setFaceDetected] = useState<boolean>(false);
  const [faceBox, setFaceBox] = useState<BoundingBox | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [processedFrames, setProcessedFrames] = useState<number>(0);
  const [modelType, setModelType] = useState<string>('ONNX Runtime Web (Wasm CPU)');

  // Samples collector
  const samplesRef = useRef<FrameSample[]>([]);
  const isRunningRef = useRef<boolean>(true);

  // Initialize camera and model
  useEffect(() => {
    let stream: MediaStream | null = null;
    isRunningRef.current = true;

    async function setupCamera() {
      try {
        resetFacialTrackerState();
        await initializeOnnxSession();
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            facingMode: 'user',
          },
          audio: false,
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play();
            setStreamActive(true);
          };
        }
      } catch (err: any) {
        console.error('Camera access error:', err);
        setCameraError(
          err.name === 'NotAllowedError'
            ? 'Camera permission denied. Please allow camera access in your browser settings.'
            : 'Unable to access webcam device. Ensure your camera is not in use by another app.'
        );
      }
    }

    setupCamera();

    // Timer
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    return () => {
      isRunningRef.current = false;
      clearInterval(timer);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Inference evaluation loop (runs every 500ms = 2 frames/sec)
  useEffect(() => {
    if (!streamActive) return;

    const interval = setInterval(async () => {
      if (!isRunningRef.current || !videoRef.current || !canvasRef.current) return;
      const video = videoRef.current;
      if (video.readyState < 2) return;

      const nowSec = performance.now() / 1000.0;
      const analysis = await analyzeFaceFrame(video, canvasRef.current);
      if (!isRunningRef.current) return;

      if (analysis.detected && analysis.box && analysis.result) {
        setFaceDetected(true);
        setFaceBox(analysis.box);
        setCurrentResult(analysis.result);
        setProcessedFrames((prev) => prev + 1);
        setModelType(
          analysis.result.usedLandmarks && analysis.result.usedOnnx
            ? '3D Landmarks + ONNX'
            : analysis.result.usedLandmarks
            ? '3D Landmarks + Fallback'
            : 'ONNX / Pixel Fallback'
        );

        samplesRef.current.push({
          timestampSec: nowSec,
          classIdx: analysis.result.classIdx,
          className: analysis.result.className,
          confidence: analysis.result.confidence,
          detected: true,
        });
      } else {
        setFaceDetected(false);
        setFaceBox(null);
        setCurrentResult(null);
        setProcessedFrames((prev) => prev + 1);
        samplesRef.current.push({
          timestampSec: nowSec,
          classIdx: -1,
          className: 'Face Not Detected',
          confidence: 0,
          detected: false,
        });
      }
    }, 500);

    return () => clearInterval(interval);
  }, [streamActive]);

  const handleFinish = useCallback(() => {
    isRunningRef.current = false;
    if (videoRef.current?.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((t) => t.stop());
    }
    onEndSession(samplesRef.current);
  }, [onEndSession]);

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const activeCategory = !faceDetected
    ? 'Face Not Detected'
    : currentResult
    ? currentResult.className
    : 'Initializing...';

  return (
    <div className="max-w-4xl mx-auto py-4 px-4 sm:px-6">
      {/* Top Header & Telemetry Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 pb-3 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <span>LIVE PRACTICE SESSION</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400 font-semibold">{formatTime(elapsedSec)}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{processedFrames} frames evaluated</span>
          </div>
          <h2 className="text-lg font-bold text-white mt-0.5">Mock Interview Recording Feed</h2>
        </div>

        <button
          onClick={handleFinish}
          className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Square className="w-3.5 h-3.5 fill-current" />
          <span>Complete Session & View Summary</span>
        </button>
      </div>

      {cameraError ? (
        <div className="p-6 bg-rose-950/40 border border-rose-800 rounded-xl text-center">
          <AlertCircle className="w-8 h-8 text-rose-400 mx-auto mb-2" />
          <h3 className="text-sm font-semibold text-rose-200">{cameraError}</h3>
          <p className="text-xs text-rose-300/80 mt-1">Please ensure your webcam is connected and unblocked.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Video Box */}
          <div className="lg:col-span-2 relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden aspect-[4/3] flex items-center justify-center shadow-lg">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover scale-x-[-1]"
            />

            {/* Hidden processing canvases */}
            <canvas ref={canvasRef} className="hidden" />
            <canvas ref={cropCanvasRef} className="hidden" />

            {/* Corner face bounding indicator */}
            {faceDetected && faceBox && videoRef.current && (
              <div
                className="absolute border-2 border-emerald-400/90 rounded pointer-events-none transition-all duration-150"
                style={{
                  top: `${(faceBox.y / videoRef.current.videoHeight) * 100}%`,
                  left: `${(1 - (faceBox.x + faceBox.width) / videoRef.current.videoWidth) * 100}%`,
                  width: `${(faceBox.width / videoRef.current.videoWidth) * 100}%`,
                  height: `${(faceBox.height / videoRef.current.videoHeight) * 100}%`,
                }}
              >
                <span className="absolute -top-6 left-0 bg-slate-900/90 text-[10px] font-mono text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-500/40 whitespace-nowrap">
                  {currentResult?.usedLandmarks ? '3D Landmarks + ONNX' : 'Face ROI'}
                </span>
              </div>
            )}

            {/* Bottom In-Video Category Overlay */}
            <div className="absolute bottom-3 left-3 right-3 bg-slate-900/90 backdrop-blur-sm border border-slate-700/60 p-3 rounded-lg flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
                  {currentResult?.cue && faceDetected
                    ? currentResult.cue
                    : 'Active Delivery Signal Proxy'}
                </span>
                <span className="text-base font-bold text-white flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      activeCategory === 'Engaged / Neutral'
                        ? 'bg-emerald-400'
                        : activeCategory === 'Nervous / Uncertain'
                        ? 'bg-amber-400'
                        : activeCategory === 'Disengaged'
                        ? 'bg-indigo-400'
                        : 'bg-rose-400'
                    }`}
                  />
                  {activeCategory}
                </span>
              </div>

              {currentResult && faceDetected && (
                <div className="text-right font-mono">
                  <span className="text-[10px] text-slate-400 block">Confidence</span>
                  <span className="text-sm font-semibold text-emerald-400 tabular-nums">
                    {(currentResult.confidence * 100).toFixed(1)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Signal Meter & Real-time Distribution Panel */}
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <h3 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3">
                Current Class Probabilities
              </h3>

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs font-medium mb-1">
                    <span className="text-emerald-400">Engaged / Neutral</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {currentResult && faceDetected
                        ? `${(currentResult.probabilities[0] * 100).toFixed(1)}%`
                        : '0.0%'}
                    </span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-400 h-full transition-all duration-300"
                      style={{
                        width: currentResult && faceDetected ? `${currentResult.probabilities[0] * 100}%` : '0%',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium mb-1">
                    <span className="text-amber-400">Nervous / Uncertain</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {currentResult && faceDetected
                        ? `${(currentResult.probabilities[1] * 100).toFixed(1)}%`
                        : '0.0%'}
                    </span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-amber-400 h-full transition-all duration-300"
                      style={{
                        width: currentResult && faceDetected ? `${currentResult.probabilities[1] * 100}%` : '0%',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium mb-1">
                    <span className="text-indigo-400">Disengaged</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {currentResult && faceDetected
                        ? `${(currentResult.probabilities[2] * 100).toFixed(1)}%`
                        : '0.0%'}
                    </span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-indigo-400 h-full transition-all duration-300"
                      style={{
                        width: currentResult && faceDetected ? `${currentResult.probabilities[2] * 100}%` : '0%',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Inference Technical Telemetry */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-xs font-mono space-y-2">
              <div className="flex justify-between text-slate-400">
                <span>Pipeline:</span>
                <span className="text-white">{modelType}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Latency:</span>
                <span className="text-white tabular-nums">
                  {currentResult ? `${currentResult.latencyMs} ms/frame` : '—'}
                </span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Sampling Cadence:</span>
                <span className="text-white">2.0 frames/sec</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Feature Vector:</span>
                <span className="text-white">11D Pose/Gaze/Blendshapes</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Scientific Disclaimer */}
      <div className="mt-4 p-3 bg-slate-950 border border-slate-800 rounded-lg text-center text-xs text-slate-400">
        {DISCLAIMER_TEXT}
      </div>
    </div>
  );
};
