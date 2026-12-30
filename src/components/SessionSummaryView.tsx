import React from 'react';
import { Download, RotateCcw, BarChart3, Clock, AlertTriangle, CheckCircle, Eye } from 'lucide-react';
import { SessionSummary } from '../utils/sessionAnalytics';

interface SessionSummaryViewProps {
  summary: SessionSummary;
  onReset: () => void;
  onOpenInsights: () => void;
}

const DISCLAIMER_TEXT =
  'Facial reaction signal – from our own trained model, a heuristic proxy for delivery, not an emotion or psychological assessment.';

export const SessionSummaryView: React.FC<SessionSummaryViewProps> = ({
  summary,
  onReset,
  onOpenInsights,
}) => {
  const downloadJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(summary, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `interviewace_session_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const formatSec = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  };

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <span>SESSION DEBRIEF</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-400">{summary.totalFrames} frames sampled</span>
          </div>
          <h2 className="text-2xl font-bold text-white mt-1">Practice Delivery Summary</h2>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={downloadJSON}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download JSON</span>
          </button>
          <button
            onClick={onReset}
            className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Practice Session</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center gap-2 text-slate-400 text-xs font-medium mb-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Session Length</span>
          </div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {formatSec(summary.sessionLengthSec)}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-medium mb-1">
            <CheckCircle className="w-3.5 h-3.5" />
            <span>Engaged / Neutral</span>
          </div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {(summary.engagedRatio * 100).toFixed(1)}%
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-medium mb-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Peak Nervous Stretch</span>
          </div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {summary.longestNervousStretchSec}s
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center gap-2 text-rose-400 text-xs font-medium mb-1">
            <Eye className="w-3.5 h-3.5" />
            <span>Face Lost Ratio</span>
          </div>
          <div className="text-xl font-bold text-white font-mono tabular-nums">
            {(summary.faceUndetectedRatio * 100).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Breakdown Ribbon */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex justify-between items-center text-xs font-semibold uppercase tracking-wider text-slate-300">
          <span>Overall Delivery Distribution</span>
          <span className="text-slate-400 lowercase font-mono">100% of analyzed frames</span>
        </div>

        {/* Stacked Percentage Bar */}
        <div className="w-full h-4 bg-slate-950 rounded-full overflow-hidden flex">
          <div
            style={{ width: `${summary.engagedRatio * 100}%` }}
            className="bg-emerald-400 h-full transition-all"
            title={`Engaged/Neutral: ${(summary.engagedRatio * 100).toFixed(1)}%`}
          />
          <div
            style={{ width: `${summary.nervousRatio * 100}%` }}
            className="bg-amber-400 h-full transition-all"
            title={`Nervous/Uncertain: ${(summary.nervousRatio * 100).toFixed(1)}%`}
          />
          <div
            style={{ width: `${summary.disengagedRatio * 100}%` }}
            className="bg-indigo-400 h-full transition-all"
            title={`Disengaged: ${(summary.disengagedRatio * 100).toFixed(1)}%`}
          />
          <div
            style={{ width: `${summary.faceUndetectedRatio * 100}%` }}
            className="bg-rose-500/80 h-full transition-all"
            title={`Face Not Detected: ${(summary.faceUndetectedRatio * 100).toFixed(1)}%`}
          />
        </div>

        {/* Legend */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span>Engaged ({(summary.engagedRatio * 100).toFixed(1)}%)</span>
          </div>
          <div className="flex items-center gap-2 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>Nervous ({(summary.nervousRatio * 100).toFixed(1)}%)</span>
          </div>
          <div className="flex items-center gap-2 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
            <span>Disengaged ({(summary.disengagedRatio * 100).toFixed(1)}%)</span>
          </div>
          <div className="flex items-center gap-2 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
            <span>Undetected ({(summary.faceUndetectedRatio * 100).toFixed(1)}%)</span>
          </div>
        </div>
      </div>

      {/* Timeline Trend Visualizer */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
          Delivery Progression Timeline
        </h3>
        <p className="text-xs text-slate-400 mb-4">
          Frame-by-frame signals across session duration. Hover to inspect individual temporal events.
        </p>

        {summary.timeline.length > 0 ? (
          <div className="h-16 w-full flex items-end gap-[1px] bg-slate-950 p-2 rounded-lg overflow-x-auto">
            {summary.timeline.map((sample, idx) => {
              const bg =
                sample.classIdx === 0
                  ? 'bg-emerald-400'
                  : sample.classIdx === 1
                  ? 'bg-amber-400'
                  : sample.classIdx === 2
                  ? 'bg-indigo-400'
                  : 'bg-rose-500';
              const height = sample.detected ? `${Math.max(30, sample.confidence * 100)}%` : '15%';

              return (
                <div
                  key={idx}
                  style={{ height }}
                  className={`flex-1 min-w-[3px] rounded-t-sm transition-all hover:opacity-80 ${bg}`}
                  title={`${sample.className} (${(sample.confidence * 100).toFixed(0)}%) at ${sample.timestampSec.toFixed(1)}s`}
                />
              );
            })}
          </div>
        ) : (
          <div className="text-center py-6 text-xs text-slate-500">No timeline frames recorded.</div>
        )}
      </div>

      {/* Rule-Based Suggestions Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400">
            <span>DETERMINISTIC SUGGESTIONS</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-400">Rule-based if/else logic (No LLM generation)</span>
          </div>
          <h3 className="text-base font-bold text-white mt-1">Delivery Feedback & Coaching Points</h3>
        </div>

        <div className="space-y-3">
          {summary.suggestions.map((item) => (
            <div
              key={item.id}
              className="p-4 bg-slate-950 border border-slate-800 rounded-lg flex items-start gap-3"
            >
              <div className="mt-1 w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-white">{item.title}</h4>
                  <span className="text-[10px] font-mono text-slate-400 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
                    {item.category}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">{item.suggestion}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Nav / Insights Trigger */}
      <div className="flex items-center justify-between p-4 bg-slate-900 border border-slate-800 rounded-xl">
        <div>
          <h4 className="text-xs font-semibold text-white">Need to defend these metrics in your viva?</h4>
          <p className="text-xs text-slate-400">
            View the 3-seed architecture comparison, confusion matrix, and offline CLI commands.
          </p>
        </div>
        <button
          onClick={onOpenInsights}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer"
        >
          Open Model Insights →
        </button>
      </div>

      {/* Mandatory Disclaimer */}
      <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg text-center text-xs text-slate-400">
        {DISCLAIMER_TEXT}
      </div>
    </div>
  );
};
