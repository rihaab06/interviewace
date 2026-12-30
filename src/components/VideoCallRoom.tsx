import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Mic,
  Volume2,
  VolumeX,
  PhoneOff,
  Send,
  RotateCcw,
  Sparkles,
  AlertCircle,
  Clock,
  Radio,
} from 'lucide-react';
import {
  InterviewConfig,
  InterviewSessionState,
  startInterviewSession,
  evaluateCandidateAnswer,
  speakQuestion,
  stopSpeaking,
  VoiceCaptureController,
} from '../utils/interviewService';
import {
  analyzeFaceFrame,
  initializeOnnxSession,
  resetFacialTrackerState,
  InferenceResult,
  BoundingBox,
} from '../utils/onnxRunner';
import { FrameSample } from '../utils/sessionAnalytics';

interface VideoCallRoomProps {
  config: InterviewConfig;
  onEndCall: (facialSamples: FrameSample[], sessionState: InterviewSessionState) => void;
}

const DISCLAIMER_TEXT =
  'Facial reaction signal – from our own trained model, a heuristic proxy for delivery, not an emotion or psychological assessment.';

export const VideoCallRoom: React.FC<VideoCallRoomProps> = ({ config, onEndCall }) => {
  // Session & Question state
  const [session, setSession] = useState<InterviewSessionState | null>(null);
  const [currentQuestion, setCurrentQuestion] = useState<string>('Initializing interview room...');
  const [isFollowup, setIsFollowup] = useState<boolean>(false);
  const [followupCount, setFollowupCount] = useState<number>(0);
  const [questionIndex, setQuestionIndex] = useState<number>(0);
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isFallbackMode, setIsFallbackMode] = useState<boolean>(false);

  // Candidate Answering & Voice state
  const [transcript, setTranscript] = useState<string>('');
  const transcriptRef = useRef<string>('');
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [autoStopOnSilence, setAutoStopOnSilence] = useState<boolean>(true);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Video & Local ONNX Facial state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [faceDetected, setFaceDetected] = useState<boolean>(false);
  const [faceBox, setFaceBox] = useState<BoundingBox | null>(null);
  const [currentFacialResult, setCurrentFacialResult] = useState<InferenceResult | null>(null);

  // Facial sample collection tagged with questionIndex
  const facialSamplesRef = useRef<FrameSample[]>([]);
  const isRunningRef = useRef<boolean>(true);

  // Call timer
  const [callDurationSec, setCallDurationSec] = useState<number>(0);

  // Hybrid Voice Capture Controller reference
  const voiceControllerRef = useRef<VoiceCaptureController | null>(null);

  const updateTranscript = useCallback((val: string) => {
    transcriptRef.current = val;
    setTranscript(val);
  }, []);

  // 1. Initialize Interview Session & Camera
  useEffect(() => {
    isRunningRef.current = true;
    let localStream: MediaStream | null = null;

    async function initRoom() {
      try {
        resetFacialTrackerState();
        await initializeOnnxSession();

        // Start Webcam
        localStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: false,
        });

        if (videoRef.current) {
          videoRef.current.srcObject = localStream;
          videoRef.current.onloadedmetadata = () => {
            videoRef.current?.play();
            setCameraActive(true);
          };
        }

        // Initialize Session with First Question
        const newSession = await startInterviewSession(config);
        setSession(newSession);
        setCurrentQuestion(newSession.currentQuestionText);
        setQuestionIndex(0);

        // Read first question aloud
        speakQuestion(newSession.currentQuestionText, {
          isMuted: false,
          onStart: () => setIsAiSpeaking(true),
          onEnd: () => setIsAiSpeaking(false),
        });
      } catch (err) {
        console.error('Room init error:', err);
      }
    }

    initRoom();

    // Call timer
    const timer = setInterval(() => {
      setCallDurationSec((prev) => prev + 1);
    }, 1000);

    // Setup Hybrid Voice Capture Controller
    const controller = new VoiceCaptureController({
      onTranscriptUpdate: (fullText) => {
        updateTranscript(fullText);
      },
      onListeningChange: (listening) => {
        setIsListening(listening);
      },
      onTranscribingChange: (transcribing) => {
        setIsTranscribing(transcribing);
      },
      onAudioLevel: (level) => {
        setAudioLevel(level);
      },
      onStatusMessage: (msg) => {
        setVoiceStatus(msg);
      },
      onError: (err) => {
        setVoiceError(err);
      },
      onSilenceDetected: () => {
        // Automatically stop capture after 3.2s of silence once user has spoken
        controller.stop();
      },
    });
    controller.setAutoStopOnSilence(true);
    voiceControllerRef.current = controller;

    return () => {
      isRunningRef.current = false;
      clearInterval(timer);
      stopSpeaking();
      controller.destroy();
      if (localStream) {
        localStream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [config, updateTranscript]);

  // 2. Local ONNX + 3D Landmark Facial Classifier Loop (~2 Hz)
  useEffect(() => {
    if (!cameraActive) return;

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
        setCurrentFacialResult(analysis.result);
        facialSamplesRef.current.push({
          timestampSec: nowSec,
          classIdx: analysis.result.classIdx,
          className: analysis.result.className,
          confidence: analysis.result.confidence,
          detected: true,
        });
      } else {
        setFaceDetected(false);
        setFaceBox(null);
        setCurrentFacialResult(null);
        facialSamplesRef.current.push({
          timestampSec: nowSec,
          classIdx: -1,
          className: 'Face Not Detected',
          confidence: 0,
          detected: false,
        });
      }
    }, 500);

    return () => clearInterval(interval);
  }, [cameraActive]);

  // Sync auto-stop toggle with controller
  useEffect(() => {
    voiceControllerRef.current?.setAutoStopOnSilence(autoStopOnSilence);
  }, [autoStopOnSilence]);

  // Handle Voice Toggle
  const toggleVoiceRecording = async () => {
    const controller = voiceControllerRef.current;
    if (!controller || isTranscribing || isAiThinking) return;

    if (isListening) {
      await controller.stop();
    } else {
      stopSpeaking();
      setIsAiSpeaking(false);
      setVoiceError(null);
      await new Promise((r) => setTimeout(r, 120));
      await controller.start(transcriptRef.current);
    }
  };

  // Submit Answer to AI Interviewer
  const handleAnswerSubmit = async () => {
    if (!session || isAiThinking || isTranscribing) return;

    let finalAnswer = transcriptRef.current.trim();
    if (isListening && voiceControllerRef.current) {
      const stoppedText = await voiceControllerRef.current.stop();
      finalAnswer = stoppedText.trim() || transcriptRef.current.trim();
    }

    if (!finalAnswer) {
      setVoiceError('No answer captured yet. Please speak into your microphone or type your response below.');
      return;
    }

    setVoiceError(null);
    setVoiceStatus(null);
    setIsAiThinking(true);
    updateTranscript('');

    try {
      const decision = await evaluateCandidateAnswer(finalAnswer);
      setIsAiThinking(false);

      if (decision.action === 'end') {
        stopSpeaking();
        if (videoRef.current?.srcObject) {
          (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
        }
        onEndCall(facialSamplesRef.current, session);
        return;
      }

      // Update question view
      setCurrentQuestion(decision.question);
      setIsFollowup(decision.action === 'follow_up');
      setFollowupCount(decision.followupCount);
      setQuestionIndex(decision.questionIndex);
      setIsFallbackMode(decision.isFallback);

      // Read new question aloud
      speakQuestion(decision.question, {
        isMuted,
        onStart: () => setIsAiSpeaking(true),
        onEnd: () => setIsAiSpeaking(false),
      });
    } catch (err) {
      console.error('Answer submission error:', err);
      setIsAiThinking(false);
    }
  };

  const handleEndCallManually = () => {
    stopSpeaking();
    voiceControllerRef.current?.destroy();
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
    }
    if (session) {
      onEndCall(facialSamplesRef.current, session);
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const activeDeliverySignal = !faceDetected
    ? 'Face Not Detected'
    : currentFacialResult
    ? currentFacialResult.className
    : 'Evaluating face...';

  return (
    <div className="max-w-6xl mx-auto py-3 px-3 sm:px-6 flex flex-col h-[calc(100vh-80px)] max-h-[920px]">
      {/* Video Call Header Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900 border border-slate-800 rounded-xl mb-3 shadow-md">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h2 className="text-xs sm:text-sm font-bold text-white tracking-wide">
              {config.role} · {config.topic}
            </h2>
          </div>
          <span className="text-slate-500 text-xs">|</span>
          <div className="flex items-center gap-1.5 text-xs font-mono text-slate-300">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span className="tabular-nums">{formatTimer(callDurationSec)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Question Stepper Indicator */}
          <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-slate-800 text-slate-300 border border-slate-700">
            {isFollowup
              ? `Follow-up ${followupCount} of ${config.maxFollowups}`
              : `Question ${questionIndex + 1} of ${config.numQuestions}`}
          </span>

          {isFallbackMode && (
            <span className="hidden sm:inline-block text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950/70 border border-amber-800 text-amber-400">
              Offline Bank Mode
            </span>
          )}

          <button
            onClick={handleEndCallManually}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm ml-2"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">End Interview</span>
          </button>
        </div>
      </div>

      {/* Main Video Call Stage (Two Participant Tiles) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1 min-h-0 mb-3">
        {/* TILE 1: AI Interviewer */}
        <div className="relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between p-4 shadow-lg group">
          {/* Top Controls on Interviewer Tile */}
          <div className="flex items-center justify-between z-10">
            <div className="flex items-center gap-2 px-2.5 py-1 bg-slate-900/90 backdrop-blur-md rounded-md border border-slate-800 text-[11px] font-medium text-slate-300">
              <span className={`w-2 h-2 rounded-full ${isAiSpeaking ? 'bg-emerald-400 animate-ping' : 'bg-slate-500'}`} />
              <span>{isAiSpeaking ? 'Speaking Question' : isAiThinking ? 'Evaluating...' : 'Listening'}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() =>
                  speakQuestion(currentQuestion, {
                    isMuted: false,
                    onStart: () => setIsAiSpeaking(true),
                    onEnd: () => setIsAiSpeaking(false),
                  })
                }
                title="Re-read question"
                className="p-1.5 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white rounded-md border border-slate-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  if (!isMuted) stopSpeaking();
                  setIsMuted(!isMuted);
                }}
                title={isMuted ? 'Unmute AI Voice' : 'Mute AI Voice'}
                className="p-1.5 bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white rounded-md border border-slate-800 transition-colors cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
              </button>
            </div>
          </div>

          {/* Center: Interviewer Avatar & Animated Audio Wave */}
          <div className="my-auto flex flex-col items-center justify-center py-4 z-10">
            <div className="relative">
              {/* Outer Pulse Waves when speaking */}
              {isAiSpeaking && (
                <div className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping duration-1000" />
              )}
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-gradient-to-tr from-slate-800 via-slate-700 to-slate-600 border-2 border-emerald-400/80 flex items-center justify-center shadow-xl relative">
                <span className="text-2xl sm:text-3xl font-bold text-white tracking-wider">AI</span>
                {isAiSpeaking && (
                  <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-emerald-500 border-2 border-slate-950 flex items-center justify-center">
                    <Radio className="w-3.5 h-3.5 text-slate-950 animate-pulse" />
                  </span>
                )}
              </div>
            </div>

            <div className="text-center mt-3">
              <h3 className="text-sm font-semibold text-white">Alex · Lead Interviewer</h3>
              <p className="text-[11px] text-slate-400">{config.role} Technical Hiring Panel</p>
            </div>
          </div>

          {/* Bottom Question Captions Strip */}
          <div className="z-10 bg-slate-900/95 backdrop-blur-md border border-slate-800/90 rounded-lg p-3 sm:p-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-400 uppercase tracking-wider mb-1">
              <span>{isFollowup ? 'Counter-Question (Follow-up)' : 'Primary Question'}</span>
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-100 leading-snug">
              "{currentQuestion}"
            </p>
          </div>
        </div>

        {/* TILE 2: Candidate Live Camera (You) */}
        <div className="relative bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex items-center justify-center shadow-lg">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover scale-x-[-1]"
          />

          {/* Hidden Canvas Processors for ONNX */}
          <canvas ref={canvasRef} className="hidden" />
          <canvas ref={cropCanvasRef} className="hidden" />

          {/* Corner face bounding box overlay */}
          {faceDetected && faceBox && videoRef.current && (
            <div
              className="absolute border-2 border-emerald-400/90 rounded pointer-events-none transition-all duration-100"
              style={{
                top: `${(faceBox.y / videoRef.current.videoHeight) * 100}%`,
                left: `${(1 - (faceBox.x + faceBox.width) / videoRef.current.videoWidth) * 100}%`,
                width: `${(faceBox.width / videoRef.current.videoWidth) * 100}%`,
                height: `${(faceBox.height / videoRef.current.videoHeight) * 100}%`,
              }}
            >
              <span className="absolute -top-5 left-0 bg-slate-900/90 text-[10px] font-mono text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-500/40">
                96x96 Face ROI
              </span>
            </div>
          )}

          {/* Top-Right Technical Overlay: Real-time Facial Delivery Signal */}
          <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-0.5 bg-slate-900/90 backdrop-blur-md px-2.5 py-1.5 rounded-lg border border-slate-800 shadow">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  activeDeliverySignal === 'Engaged / Neutral'
                    ? 'bg-emerald-400'
                    : activeDeliverySignal === 'Nervous / Uncertain'
                    ? 'bg-amber-400'
                    : activeDeliverySignal === 'Disengaged'
                    ? 'bg-indigo-400'
                    : 'bg-rose-400'
                }`}
              />
              <span className="text-[11px] font-semibold text-white">{activeDeliverySignal}</span>
              {currentFacialResult && faceDetected && (
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {(currentFacialResult.confidence * 100).toFixed(0)}%
                </span>
              )}
            </div>
            {currentFacialResult?.cue && faceDetected && (
              <span className="text-[10px] text-slate-400">{currentFacialResult.cue}</span>
            )}
          </div>

          {/* Bottom-Left Name Badge on Candidate Tile */}
          <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-md border border-slate-800 text-xs text-white">
            <span className="font-medium">You (Candidate)</span>
            <span className="text-slate-500">·</span>
            <span className="text-[11px] font-mono text-emerald-400">
              {currentFacialResult?.usedLandmarks ? '3D Landmarks + ONNX' : 'ONNX Active'}
            </span>
          </div>
        </div>
      </div>

      {/* Candidate Response Tray: Voice & Text Interaction */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 shadow-xl">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-2.5">
          <div className="flex flex-wrap items-center gap-3">
            {/* Primary Push-to-Talk Button */}
            <button
              type="button"
              onClick={toggleVoiceRecording}
              disabled={isTranscribing || isAiThinking}
              className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                isTranscribing
                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300 cursor-wait'
                  : isListening
                  ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold shadow-md'
              }`}
            >
              {isTranscribing ? (
                <>
                  <Sparkles className="w-4 h-4 animate-spin" />
                  <span>Transcribing Voice...</span>
                </>
              ) : isListening ? (
                <>
                  <Mic className="w-4 h-4 fill-current animate-pulse" />
                  <span>Stop &amp; Capture Voice</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>Answer by Voice</span>
                </>
              )}
            </button>

            {/* Live Microphone Volume Meter */}
            {isListening && (
              <div
                className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg"
                title="Live microphone input level"
              >
                {[0.15, 0.3, 0.5, 0.7, 0.9].map((threshold, idx) => (
                  <span
                    key={idx}
                    className={`w-1 rounded-full transition-all duration-75 ${
                      audioLevel >= threshold ? 'bg-emerald-400' : 'bg-slate-700'
                    }`}
                    style={{ height: `${8 + idx * 3}px` }}
                  />
                ))}
                <span className="text-[10px] font-mono text-emerald-400 ml-1">MIC LIVE</span>
              </div>
            )}

            {/* Auto-stop on silence toggle */}
            <label className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoStopOnSilence}
                onChange={(e) => setAutoStopOnSilence(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-700 text-emerald-500 focus:ring-emerald-400"
              />
              <span>Auto-stop on silence</span>
            </label>
          </div>

          {/* Done Answering Action Button */}
          <button
            type="button"
            onClick={handleAnswerSubmit}
            disabled={isAiThinking || isTranscribing || (!transcript.trim() && !isListening)}
            className={`px-5 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
              !isAiThinking && !isTranscribing && (transcript.trim() || isListening)
                ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-md cursor-pointer font-bold'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            {isAiThinking ? (
              <>
                <Sparkles className="w-4 h-4 animate-spin text-sky-400" />
                <span>AI Interviewer is Evaluating...</span>
              </>
            ) : isListening ? (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Stop Mic &amp; Send Answer</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>Done Answering (Send to AI)</span>
              </>
            )}
          </button>
        </div>

        {/* Voice Status / Error Banner */}
        {voiceError && (
          <div className="mb-2 px-3 py-1.5 bg-rose-950/60 border border-rose-800/80 rounded-lg text-[11px] text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{voiceError}</span>
          </div>
        )}
        {!voiceError && voiceStatus && (
          <div className="mb-2 px-3 py-1.5 bg-sky-950/50 border border-sky-800/70 rounded-lg text-[11px] text-sky-300 flex items-center gap-2">
            <Mic className="w-3.5 h-3.5 shrink-0 animate-pulse" />
            <span>{voiceStatus}</span>
          </div>
        )}

        {/* Live Transcript / Editable Answer Area */}
        <div className="relative">
          <textarea
            rows={2}
            value={transcript}
            onChange={(e) => updateTranscript(e.target.value)}
            placeholder={
              isListening
                ? 'Listening to your microphone... Speak your answer clearly (live captions or automatic transcription on stop).'
                : 'Click "Answer by Voice" to speak your answer, or type/edit your response directly here.'
            }
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none font-sans"
          />
          {transcript && (
            <span className="absolute bottom-2 right-2 text-[10px] font-mono text-slate-500">
              {transcript.trim().split(/\s+/).filter(Boolean).length} words
            </span>
          )}
        </div>

        {/* Persistent Bottom Disclaimer */}
        <p className="text-center text-[10px] text-slate-500 mt-2">
          {DISCLAIMER_TEXT}
        </p>
      </div>
    </div>
  );
};
