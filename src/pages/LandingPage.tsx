import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Video, Compass, BarChart3, Lock } from 'lucide-react';
import metricsData from '../../ml/results/metrics.json';
import { useAuth } from '../context/AuthContext';

const HERO_IMAGE_PATH = '/src/assets/images/hero_interview_studio_1794845708148.jpg';

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const accuracyPct = (metricsData.test_accuracy * 100).toFixed(2);
  const latencyMs = metricsData.cpu_inference_latency_ms.toFixed(1);

  return (
    <div className="flex-1 flex flex-col">
      {/* 1. Hero Section */}
      <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Column: Headline, Value Proposition & Single Primary CTA */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <div className="flex items-center gap-2.5 text-xs font-mono text-emerald-400 mb-4">
              <span>Role Roadmaps</span>
              <span aria-hidden="true">·</span>
              <span>Text-Only AI Interviewer</span>
              <span aria-hidden="true">·</span>
              <span>Local ONNX Model</span>
            </div>

            <h1
              className="text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12] max-w-xl"
              style={{ textWrap: 'balance' }}
            >
              Practice realistic interviews with private delivery feedback
            </h1>

            <p className="mt-5 text-base text-slate-300 leading-relaxed max-w-xl">
              Follow structured four-level roadmaps for your target job role, answer adaptive
              follow-up questions in a simulated video call, and review delivery composure signals
              computed entirely inside your browser.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              {user ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Go to Dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Create free account</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-200 border border-slate-700 hover:border-slate-500 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Log in</span>
                  </Link>
                </>
              )}
            </div>

            <p className="mt-4 text-xs text-slate-400">
              No credit card required · Webcam video never leaves your device
            </p>
          </div>

          {/* Right Column: Authentic 16:9 Studio Image */}
          <div className="lg:col-span-6 flex">
            <div className="relative w-full min-h-[280px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
              {!heroImgFailed ? (
                <img
                  src={HERO_IMAGE_PATH}
                  alt="Candidate practicing a video mock interview at a desk with a laptop"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover lg:h-full"
                />
              ) : (
                <div className="w-full h-full min-h-[320px] flex flex-col items-center justify-center p-8 bg-slate-900 text-slate-400">
                  <Video className="w-10 h-10 text-emerald-400 mb-3" />
                  <p className="text-sm font-medium text-slate-200">
                    Local Browser Interview Simulation
                  </p>
                  <p className="text-xs text-slate-400 mt-1 text-center max-w-xs">
                    Real-time ONNX facial delivery analysis paired with adaptive text questioning.
                  </p>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent pointer-events-none" />
              <div className="absolute bottom-0 inset-x-0 p-5 sm:p-6">
                <p className="text-xs font-mono text-emerald-300">
                  On-Device ONNX Runtime · Zero Video Uploads
                </p>
                <p className="text-sm font-medium text-white mt-1">
                  3 delivery proxy signals tracked locally alongside transcript-only AI follow-ups.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Verified Proof Strip directly adjacent to Hero claims */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-slate-800/80 py-6">
          <div>
            <div className="text-2xl font-bold text-white font-mono tabular-nums">{accuracyPct}%</div>
            <div className="text-xs text-slate-400 mt-1">
              Held-out test accuracy on fine-tuned dataset
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-white font-mono tabular-nums">{latencyMs} ms</div>
            <div className="text-xs text-slate-400 mt-1">
              CPU inference latency per video frame
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-white font-mono tabular-nums">4 Levels</div>
            <div className="text-xs text-slate-400 mt-1">
              16 structured roadmap topics per job role
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-white font-mono tabular-nums">0 Frames</div>
            <div className="text-xs text-slate-400 mt-1">
              Raw webcam frames or transcripts saved to DB
            </div>
          </div>
        </div>
      </section>

      {/* 2. How It Works (3 Steps) */}
      <section
        id="how-it-works"
        className="border-t border-slate-900 bg-slate-900/35 py-16 lg:py-20 px-4 sm:px-6"
      >
        <div className="max-w-6xl mx-auto">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              How InterviewAce works in three steps
            </h2>
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">
              Every session separates what you say from how you present it—combining structured role
              progression with private, local facial delivery modeling.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="border border-slate-800 bg-slate-950/70 rounded-xl p-6 space-y-3">
              <div className="text-xs font-mono text-emerald-400">01. Select a Role & Level</div>
              <h3 className="text-lg font-semibold text-white">
                Follow a structured four-level roadmap
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Pick a preset track like Software Engineer or Data Analyst, or generate a custom
                four-level roadmap spanning Beginner, Intermediate, Advanced, and Professional.
              </p>
            </div>

            <div className="border border-slate-800 bg-slate-950/70 rounded-xl p-6 space-y-3">
              <div className="text-xs font-mono text-emerald-400">02. Practice in Video Call</div>
              <h3 className="text-lg font-semibold text-white">
                Respond by voice while ONNX runs locally
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Our interviewer asks level-calibrated questions and probes brief answers with
                targeted counter-questions using text transcripts only, while our custom ONNX model
                scores delivery cues inside your browser.
              </p>
            </div>

            <div className="border border-slate-800 bg-slate-950/70 rounded-xl p-6 space-y-3">
              <div className="text-xs font-mono text-emerald-400">03. Review & Unlock Levels</div>
              <h3 className="text-lg font-semibold text-white">
                Track rubric mastery across sessions
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Receive 4-dimension content feedback—relevance, structure, specificity, and
                clarity—alongside session delivery summaries to unlock the next career level.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Asymmetric Capabilities Bento Grid */}
      <section className="py-16 lg:py-20 px-4 sm:px-6 max-w-6xl w-full mx-auto">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Built for accountable, verifiable interview prep
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 border border-slate-800 bg-slate-900/60 rounded-xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 mb-2">
                <Video className="w-4 h-4" />
                <span>Custom-Trained ONNX Delivery Classifier</span>
              </div>
              <h3 className="text-xl font-semibold text-white">
                Pretrained on FER2013, fine-tuned on mock-interview video frames
              </h3>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed max-w-2xl">
                Unlike black-box cloud emotion APIs, InterviewAce runs our own MobileNetV3-Small
                model exported to ONNX locally on your CPU. It outputs three delivery signal
                proxies: Engaged / Neutral, Nervous / Uncertain, and Disengaged.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-400 font-mono tabular-nums">
                Macro-F1: {metricsData.macro_f1.toFixed(4)} · GroupKFold by participant
              </span>
              <Link
                to="/insights"
                className="text-emerald-400 hover:text-emerald-300 font-medium whitespace-nowrap shrink-0"
              >
                View benchmark details →
              </Link>
            </div>
          </div>

          <div className="border border-slate-800 bg-slate-900/60 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
              <Compass className="w-4 h-4" />
              <span>Level Progression</span>
            </div>
            <h3 className="text-lg font-semibold text-white">Config-driven mastery rules</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Topics mark covered at <span className="text-slate-200 font-mono tabular-nums">≥ 60%</span>{' '}
              content score. Completing all topics in a level with a{' '}
              <span className="text-slate-200 font-mono tabular-nums">≥ 70%</span> recent average
              unlocks the next stage.
            </p>
          </div>

          <div className="border border-slate-800 bg-slate-900/60 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
              <BarChart3 className="w-4 h-4" />
              <span>Delivery Never Penalizes Score</span>
            </div>
            <h3 className="text-lg font-semibold text-white">Strict separation of concerns</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Your facial delivery trend is strictly informative feedback. Only the text-only
              rubric on what you answered determines topic coverage and level unlocks.
            </p>
          </div>

          <div className="md:col-span-2 border border-slate-800 bg-slate-900/60 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
              <Lock className="w-4 h-4" />
              <span>Minimal Data Retention</span>
            </div>
            <h3 className="text-xl font-semibold text-white">
              Scores and structured feedback only—no transcripts or recordings stored
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
              Once a session finishes, your role dashboard persists numeric rubric scores, strengths,
              improvements, and aggregate delivery percentages. Full answer transcripts and raw
              webcam frames are discarded immediately, and you can delete your account anytime.
            </p>
          </div>
        </div>
      </section>

      {/* 4. Privacy & Ethics Notice */}
      <section id="privacy" className="border-t border-slate-900 bg-slate-950 py-14 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto border border-slate-800 bg-slate-900/50 rounded-xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2.5 text-emerald-400">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <h2 className="text-lg font-bold text-white">Privacy, Speech & Ethics Notice</h2>
          </div>

          <p className="text-sm text-slate-300 leading-relaxed">
            In alignment with Barrett et al. (2019), InterviewAce treats facial classification
            strictly as a <strong className="text-white">heuristic delivery signal proxy</strong>{' '}
            for camera-facing composure during interview rehearsal—never as objective truth about
            internal mental state, personality, or hiring suitability.
          </p>

          <ul className="space-y-2 text-xs text-slate-400 leading-relaxed list-disc pl-5">
            <li>
              <strong className="text-slate-200">On-Device Video Isolation:</strong> Webcam frames
              are processed exclusively in local browser memory via ONNX Runtime Web and are never
              transmitted to the backend or stored in SQLite.
            </li>
            <li>
              <strong className="text-slate-200">Text-Only AI Interviewer:</strong> The language
              model receives only your transcribed answer text to ask relevant follow-ups and
              produce rubric feedback. It never sees images, video, or facial category labels.
            </li>
            <li>
              <strong className="text-slate-200">Browser Speech Recognition Disclosure:</strong>{' '}
              Using voice input via the browser Web Speech API in Chrome may stream microphone audio
              to Google&apos;s speech recognition service; you may also type answers at any time.
            </li>
          </ul>
        </div>
      </section>

      {/* 5. Quiet Footer */}
      <footer className="border-t border-slate-900 py-8 px-4 sm:px-6 mt-auto">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div>InterviewAce · Custom ONNX Delivery Proxy Model + Role Interview Coach</div>
          <div className="flex items-center gap-6">
            <Link to="/insights" className="hover:text-slate-300 transition-colors">
              Model Insights
            </Link>
            {user ? (
              <Link to="/dashboard" className="hover:text-slate-300 transition-colors">
                Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="hover:text-slate-300 transition-colors">
                  Log in
                </Link>
                <Link to="/register" className="hover:text-slate-300 transition-colors">
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
};
