import React, { useState } from 'react';
import { ShieldCheck, Video, Info, CheckCircle2 } from 'lucide-react';

interface ConsentScreenProps {
  onStart: () => void;
  onOpenInsights: () => void;
}

export const ConsentScreen: React.FC<ConsentScreenProps> = ({ onStart, onOpenInsights }) => {
  const [hasAcknowledged, setHasAcknowledged] = useState(false);

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 mb-2">
            <span>RESEARCH CAPSTONE</span>
            <span aria-hidden="true">·</span>
            <span>ACADEMIC EVALUATION</span>
            <span aria-hidden="true">·</span>
            <span>ZERO CLOUD APIS</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mb-3">
            InterviewAce Practice Studio
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
            Practice behavioral interviews with real-time feedback powered by our own custom-trained
            facial reaction model. All visual processing runs entirely inside your device's memory.
          </p>
        </div>

        {/* Privacy & Ethics Principles */}
        <div className="space-y-4 mb-8">
          <div className="flex items-start gap-3 p-4 bg-slate-950 border border-slate-800/80 rounded-lg">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-white">Absolute Local Privacy (No Video Storage)</h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Video frames are sampled transiently in browser RAM at 1–2 Hz and discarded immediately after classification.
                No images or video recordings ever leave your machine or touch a cloud server.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-4 bg-slate-950 border border-slate-800/80 rounded-lg">
            <Info className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-white">Scientific Delivery Signal Proxies</h3>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                In accordance with Barrett et al. (2019), facial movements do not constitute emotion or psychological states.
                Our custom-trained model detects visible physical delivery signals (<span className="text-emerald-400">Engaged/Neutral</span>, <span className="text-amber-400">Nervous/Uncertain</span>, <span className="text-indigo-400">Disengaged</span>) as practical proxies for self-coaching.
              </p>
            </div>
          </div>
        </div>

        {/* Participant Protocol Checkbox */}
        <label className="flex items-start gap-3 p-3 bg-slate-800/40 rounded-lg cursor-pointer mb-8 hover:bg-slate-800/60 transition-colors">
          <input
            type="checkbox"
            checked={hasAcknowledged}
            onChange={(e) => setHasAcknowledged(e.target.checked)}
            className="mt-1 w-4 h-4 rounded border-slate-700 text-emerald-500 focus:ring-emerald-400"
          />
          <span className="text-xs text-slate-300">
            I understand that this tool operates as an educational delivery feedback mirror, outputs are heuristic proxies rather than diagnostic scores, and no video data is retained.
          </span>
        </label>

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-800">
          <button
            onClick={onOpenInsights}
            className="text-xs text-slate-400 hover:text-white underline underline-offset-4 transition-colors"
          >
            Review ML Model Card & Benchmark Insights →
          </button>

          <button
            onClick={onStart}
            disabled={!hasAcknowledged}
            className={`w-full sm:w-auto px-6 py-2.5 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
              hasAcknowledged
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 shadow-md cursor-pointer'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>Enable Camera & Begin Session</span>
          </button>
        </div>
      </div>
    </div>
  );
};
