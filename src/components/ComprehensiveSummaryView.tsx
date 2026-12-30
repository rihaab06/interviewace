import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  RotateCcw,
  AlertTriangle,
  CheckCircle,
  Sparkles,
  Award,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  InterviewSessionState,
  QuestionSummaryFeedback,
  generateContentFeedback,
} from '../utils/interviewService';
import { computeSessionAnalytics, SessionSummary, FrameSample } from '../utils/sessionAnalytics';
import { CareerLevel, SaveSessionResult, saveRoleSession } from '../utils/rolesApi';

interface ComprehensiveSummaryProps {
  sessionState: InterviewSessionState;
  facialSamples: FrameSample[];
  onReset: () => void;
  onOpenInsights: () => void;
}

const DISCLAIMER_TEXT =
  'Facial reaction signal - from our own trained model, a heuristic proxy for delivery, not an emotion or psychological assessment.';

export const ComprehensiveSummaryView: React.FC<ComprehensiveSummaryProps> = ({
  sessionState,
  facialSamples,
  onReset,
  onOpenInsights,
}) => {
  const navigate = useNavigate();
  const [contentFeedbacks, setContentFeedbacks] = useState<QuestionSummaryFeedback[]>([]);
  const [loadingAiFeedback, setLoadingAiFeedback] = useState<boolean>(true);
  const [expandedQuestion, setExpandedQuestion] = useState<number>(0);

  const [savedResult, setSavedResult] = useState<SaveSessionResult | null>(null);
  const [saveError, setSaveError] = useState<string>('');
  const hasSavedRef = useRef(false);

  // Compute facial metrics
  const facialSummary: SessionSummary = computeSessionAnalytics(facialSamples);

  useEffect(() => {
    async function loadFeedbackAndSave() {
      setLoadingAiFeedback(true);
      try {
        const feedbacks = await generateContentFeedback();
        setContentFeedbacks(feedbacks);

        // If launched from a Role Roadmap, persist rubric score & feedback (no raw transcripts/frames)
        const roleId = sessionState.config.roleId;
        if (roleId && !hasSavedRef.current && feedbacks.length > 0) {
          hasSavedRef.current = true;
          const engagedPct = Number((facialSummary.engagedRatio * 100).toFixed(1));
          const nervousPct = Number((facialSummary.nervousRatio * 100).toFixed(1));
          const disengagedPct = Number((facialSummary.disengagedRatio * 100).toFixed(1));

          let dominant = 'Engaged / Neutral';
          if (nervousPct > engagedPct && nervousPct >= disengagedPct) dominant = 'Nervous / Uncertain';
          else if (disengagedPct > engagedPct && disengagedPct > nervousPct) dominant = 'Disengaged';

          try {
            const saved = await saveRoleSession(roleId, {
              level: sessionState.config.difficulty as CareerLevel,
              topic: sessionState.config.topic,
              feedback_per_question: feedbacks.map((fb) => ({
                question_index: fb.questionIndex,
                question_text: fb.questionText,
                strengths: fb.strengths,
                improvements: fb.improvements,
                better_answer: fb.betterAnswer,
                rubric: fb.rubric || { relevance: 3, structure: 3, specificity: 3, clarity: 3 },
              })),
              facial_summary: {
                dominant_signal: dominant,
                engaged_pct: engagedPct,
                nervous_pct: nervousPct,
                disengaged_pct: disengagedPct,
                frames_analyzed: facialSummary.totalFrames,
              },
            });
            setSavedResult(saved);
          } catch (saveErr: any) {
            setSaveError(saveErr?.message || 'Could not save session to your role progress.');
          }
        }
      } catch (e) {
        console.error('Failed to generate content feedback:', e);
      } finally {
        setLoadingAiFeedback(false);
      }
    }
    loadFeedbackAndSave();
  }, [sessionState, facialSummary.engagedRatio, facialSummary.nervousRatio, facialSummary.disengagedRatio, facialSummary.totalFrames]);

  const computeLocalOverallScore = () => {
    if (savedResult) return savedResult.content_score;
    if (!contentFeedbacks.length) return 0;
    const sum = contentFeedbacks.reduce((acc, fb) => {
      const r = fb.rubric || { relevance: 3, structure: 3, specificity: 3, clarity: 3 };
      return acc + ((r.relevance + r.structure + r.specificity + r.clarity) / 20) * 100;
    }, 0);
    return Math.round((sum / contentFeedbacks.length) * 100) / 100;
  };

  const downloadFullReportJSON = () => {
    const reportPayload = {
      interview_session: {
        sessionId: sessionState.sessionId,
        role: sessionState.config.role,
        topic: sessionState.config.topic,
        difficulty: sessionState.config.difficulty,
        totalQuestions: sessionState.history.length,
        contentScore: computeLocalOverallScore(),
      },
      content_evaluation: contentFeedbacks,
      facial_delivery_signals: {
        sessionLengthSec: facialSummary.sessionLengthSec,
        totalFramesSampled: facialSummary.totalFrames,
        distribution: {
          engagedPercent: Number((facialSummary.engagedRatio * 100).toFixed(1)),
          nervousPercent: Number((facialSummary.nervousRatio * 100).toFixed(1)),
          disengagedPercent: Number((facialSummary.disengagedRatio * 100).toFixed(1)),
          faceUndetectedPercent: Number((facialSummary.faceUndetectedRatio * 100).toFixed(1)),
        },
        longestNervousStretchSec: facialSummary.longestNervousStretchSec,
        ruleBasedDeliverySuggestions: facialSummary.suggestions,
      },
      exportedAt: new Date().toISOString(),
    };

    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(reportPayload, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `interviewace_complete_debrief_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const formatSec = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  };

  const overallScore = computeLocalOverallScore();

  return (
    <div className="max-w-4xl w-full mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <span>INTERVIEW DEBRIEF</span>
            <span aria-hidden="true">·</span>
            <span>{sessionState.config.role}</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-400">
              {sessionState.config.topic} ({sessionState.config.difficulty})
            </span>
          </div>
          <h2 className="text-2xl font-bold text-white mt-1">Comprehensive Practice Summary</h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={downloadFullReportJSON}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Report JSON</span>
          </button>

          {sessionState.config.returnTo ? (
            <button
              onClick={() => navigate(sessionState.config.returnTo!)}
              className="px-4 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Role Roadmap</span>
            </button>
          ) : (
            <button
              onClick={onReset}
              className="px-3.5 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Start New Interview</span>
            </button>
          )}
        </div>
      </div>

      {/* Role Progress & Level Unlock Banner (when launched from a Roadmap) */}
      {savedResult && (
        <div className="border border-emerald-800/80 bg-emerald-950/30 rounded-xl p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Session saved to {sessionState.config.role} ({sessionState.config.difficulty})
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Content score:{' '}
                  <span className="font-mono font-bold text-white tabular-nums">
                    {savedResult.content_score.toFixed(1)}%
                  </span>{' '}
                  ·{' '}
                  {savedResult.topic_covered
                    ? 'Topic marked as covered (≥ 60%)'
                    : 'Below 60% topic pass threshold — practice again to cover'}
                </p>
              </div>
            </div>

            {savedResult.level_completed && savedResult.unlocked_level && (
              <div className="px-3.5 py-2 rounded-lg bg-emerald-400 text-slate-950 text-xs font-bold shrink-0">
                Unlocked {savedResult.unlocked_level} Level!
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-emerald-900/50 text-xs font-mono tabular-nums">
            {Object.entries(savedResult.rubric_average).map(([dim, val]) => (
              <div key={dim} className="flex items-center justify-between bg-slate-950/70 px-3 py-2 rounded-lg">
                <span className="capitalize text-slate-400">{dim}</span>
                <span className="text-emerald-300 font-semibold">{Number(val).toFixed(1)} / 5</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {saveError && (
        <div className="p-3.5 rounded-lg border border-amber-800 bg-amber-950/40 text-xs text-amber-200">
          {saveError}
        </div>
      )}

      {/* PILLAR 1: AI Content Evaluation & Feedback */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" />
            <h3 className="text-sm font-bold text-white">AI Interviewer Content Feedback (Per Question)</h3>
          </div>
          {!loadingAiFeedback && (
            <span className="text-xs font-mono text-slate-300 tabular-nums">
              Overall Rubric: <strong className="text-white">{overallScore.toFixed(1)}%</strong>
            </span>
          )}
        </div>

        {loadingAiFeedback ? (
          <div className="p-8 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-2">
            <Sparkles className="w-5 h-5 text-sky-400 animate-spin" />
            <span>Evaluating your response transcripts and scoring the 4-dimension rubric…</span>
          </div>
        ) : (
          <div className="space-y-3">
            {contentFeedbacks.map((fb, idx) => {
              const isExpanded = expandedQuestion === idx;
              return (
                <div
                  key={idx}
                  className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedQuestion(isExpanded ? -1 : idx)}
                    className="w-full p-4 flex items-center justify-between text-left hover:bg-slate-900/50 transition-colors cursor-pointer"
                  >
                    <div>
                      <span className="text-[10px] font-mono text-sky-400 uppercase tracking-wider block">
                        Question {idx + 1}
                      </span>
                      <h4 className="text-xs sm:text-sm font-semibold text-white mt-0.5">
                        &ldquo;{fb.questionText}&rdquo;
                      </h4>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="p-4 pt-0 border-t border-slate-900 space-y-3.5 text-xs">
                      {/* Candidate Transcripts (ephemeral UI display only; not stored in DB) */}
                      <div className="p-3 bg-slate-900/60 rounded-md">
                        <span className="text-[10px] font-mono text-slate-400 block mb-1">
                          Your Ephemeral Transcript (not persisted to database):
                        </span>
                        <p className="text-slate-300 italic leading-relaxed">
                          &ldquo;{fb.candidateAnswers.join(' ') || 'No spoken transcript recorded.'}&rdquo;
                        </p>
                      </div>

                      {/* Strengths & Improvements Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-3 bg-emerald-950/20 border border-emerald-900/40 rounded-md">
                          <span className="text-[11px] font-semibold text-emerald-400 block mb-1.5 flex items-center gap-1.5">
                            <CheckCircle className="w-3.5 h-3.5" />
                            Demonstrated Strengths
                          </span>
                          <ul className="space-y-1 text-slate-300">
                            {fb.strengths.map((s, sIdx) => (
                              <li key={sIdx} className="flex items-start gap-1.5">
                                <span className="text-emerald-400">•</span>
                                <span>{s}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="p-3 bg-amber-950/20 border border-amber-900/40 rounded-md">
                          <span className="text-[11px] font-semibold text-amber-400 block mb-1.5 flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Actionable Improvements
                          </span>
                          <ul className="space-y-1 text-slate-300">
                            {fb.improvements.map((imp, iIdx) => (
                              <li key={iIdx} className="flex items-start gap-1.5">
                                <span className="text-amber-400">•</span>
                                <span>{imp}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {/* Model Better Answer */}
                      <div className="p-3 bg-slate-900 border border-slate-800 rounded-md">
                        <span className="text-[11px] font-semibold text-sky-400 block mb-1">
                          Exemplary Model Answer:
                        </span>
                        <p className="text-slate-200 leading-relaxed">{fb.betterAnswer}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <p className="text-[10px] text-slate-500 italic text-center pt-1">
              Note: Content feedback is AI-generated based strictly on candidate transcripts and may be imperfect.
            </p>
          </div>
        )}
      </div>

      {/* PILLAR 2: Facial Delivery Signal Summary (Custom ONNX Model) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">Facial Delivery Signal Proxy Summary (Our Model)</h3>
          </div>
          <span className="text-xs font-mono text-emerald-400">
            ONNX CPU Real-Time
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <div className="text-slate-400 text-[11px] mb-0.5">Session Length</div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {formatSec(facialSummary.sessionLengthSec)}
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <div className="text-emerald-400 text-[11px] mb-0.5">Engaged / Neutral</div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {(facialSummary.engagedRatio * 100).toFixed(1)}%
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <div className="text-amber-400 text-[11px] mb-0.5">Peak Nervous Stretch</div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {facialSummary.longestNervousStretchSec}s
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800/80 rounded-lg p-3">
            <div className="text-rose-400 text-[11px] mb-0.5">Face Lost Ratio</div>
            <div className="text-lg font-bold text-white font-mono tabular-nums">
              {(facialSummary.faceUndetectedRatio * 100).toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Stacked Delivery Distribution Ribbon */}
        <div className="space-y-2">
          <div className="w-full h-3.5 bg-slate-950 rounded-full overflow-hidden flex">
            <div
              style={{ width: `${facialSummary.engagedRatio * 100}%` }}
              className="bg-emerald-400 h-full"
            />
            <div
              style={{ width: `${facialSummary.nervousRatio * 100}%` }}
              className="bg-amber-400 h-full"
            />
            <div
              style={{ width: `${facialSummary.disengagedRatio * 100}%` }}
              className="bg-indigo-400 h-full"
            />
            <div
              style={{ width: `${facialSummary.faceUndetectedRatio * 100}%` }}
              className="bg-rose-500/80 h-full"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-300 font-mono tabular-nums">
            <span>Engaged ({(facialSummary.engagedRatio * 100).toFixed(1)}%)</span>
            <span>Nervous ({(facialSummary.nervousRatio * 100).toFixed(1)}%)</span>
            <span>Disengaged ({(facialSummary.disengagedRatio * 100).toFixed(1)}%)</span>
            <span>Undetected ({(facialSummary.faceUndetectedRatio * 100).toFixed(1)}%)</span>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-800">
          <span className="text-[11px] font-mono text-emerald-400 uppercase tracking-wider block">
            Rule-Based Delivery Observations (never affects pass/fail)
          </span>
          <div className="space-y-2">
            {facialSummary.suggestions.map((item) => (
              <div
                key={item.id}
                className="p-3 bg-slate-950 border border-slate-800 rounded-lg"
              >
                <h5 className="text-xs font-semibold text-white">{item.title}</h5>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">{item.suggestion}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Model Insights Bar */}
      <div className="flex items-center justify-between p-4 bg-slate-900 border border-slate-800 rounded-xl text-xs">
        <div>
          <h4 className="font-semibold text-white">Review the custom-trained ONNX model architecture</h4>
          <p className="text-slate-400">Training curves, 3-seed benchmark comparison, and offline CLI demonstration.</p>
        </div>
        <button
          onClick={onOpenInsights}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-medium transition-colors cursor-pointer"
        >
          Open Model Insights →
        </button>
      </div>

      {/* Mandatory Scientific Disclaimer */}
      <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-center text-xs text-slate-400">
        {DISCLAIMER_TEXT}
      </div>
    </div>
  );
};
