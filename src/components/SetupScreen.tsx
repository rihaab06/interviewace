import React, { useState } from 'react';
import { Video, Shield, Mic, CheckCircle2, Sliders, Sparkles, BookOpen } from 'lucide-react';
import { InterviewConfig } from '../utils/interviewService';

interface SetupScreenProps {
  onStartCall: (config: InterviewConfig) => void;
  onOpenInsights: () => void;
}

const ROLE_PRESETS = [
  'Software Engineer',
  'Data Analyst',
  'Product Manager',
  'HR Specialist',
];

const TOPIC_PRESETS: Record<string, string[]> = {
  'Software Engineer': ['Python', 'DSA', 'System Design', 'Behavioral'],
  'Data Analyst': ['SQL', 'Python', 'Statistics', 'Behavioral'],
  'Product Manager': ['Product Design', 'Behavioral', 'Strategy'],
  'HR Specialist': ['Behavioral', 'Conflict Resolution', 'Compliance'],
};

export const SetupScreen: React.FC<SetupScreenProps> = ({ onStartCall, onOpenInsights }) => {
  const [role, setRole] = useState<string>('Software Engineer');
  const [customRole, setCustomRole] = useState<string>('');
  const [topic, setTopic] = useState<string>('Python');
  const [customTopic, setCustomTopic] = useState<string>('');
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced' | 'Professional'>('Beginner');
  const [numQuestions, setNumQuestions] = useState<number>(3);
  const [maxFollowups, setMaxFollowups] = useState<number>(1);
  const [hasAcknowledgedConsent, setHasAcknowledgedConsent] = useState<boolean>(false);

  const activeRole = customRole.trim() || role;
  const activeTopic = customTopic.trim() || topic;
  const availableTopics = TOPIC_PRESETS[role] || ['General Knowledge', 'Behavioral'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAcknowledgedConsent) return;

    onStartCall({
      role: activeRole,
      topic: activeTopic,
      difficulty,
      numQuestions,
      maxFollowups,
    });
  };

  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-8 shadow-xl">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 mb-2">
            <span>AI INTERVIEW STUDIO</span>
            <span aria-hidden="true">·</span>
            <span>VIDEO CALL SIMULATION</span>
            <span aria-hidden="true">·</span>
            <span>FACIAL PROXY MODEL</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Setup Your Practice Interview
          </h1>
          <p className="text-sm text-slate-300 mt-1 leading-relaxed">
            Select your target role and interview topics. The AI interviewer will conduct a realistic video call,
            speak questions aloud, and ask dynamic counter-questions based on your speech transcripts.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Role Selection */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              1. Target Job Role
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
              {ROLE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setRole(preset);
                    setCustomRole('');
                    if (TOPIC_PRESETS[preset]?.[0]) {
                      setTopic(TOPIC_PRESETS[preset][0]);
                    }
                  }}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
                    role === preset && !customRole
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-300 font-semibold'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="Or enter a custom role (e.g. Cloud Solutions Architect)"
              value={customRole}
              onChange={(e) => setCustomRole(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Topic & Focus */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
              2. Interview Focus / Topic
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
              {availableTopics.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setTopic(preset);
                    setCustomTopic('');
                  }}
                  className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left ${
                    topic === preset && !customTopic
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-300 font-semibold'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              placeholder="Or enter a specific topic (e.g. React Architecture, Kubernetes)"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Difficulty & Length Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Seniority / Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as any)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="Beginner">Beginner (Foundations)</option>
                <option value="Intermediate">Intermediate (Applied &amp; Core)</option>
                <option value="Advanced">Advanced (System Scale &amp; Nuance)</option>
                <option value="Professional">Professional (Strategy &amp; Leadership)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Main Questions
              </label>
              <select
                value={numQuestions}
                onChange={(e) => setNumQuestions(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value={3}>3 Main Questions (~8 mins)</option>
                <option value={4}>4 Main Questions (~12 mins)</option>
                <option value={5}>5 Main Questions (~15 mins)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Max Counter-Questions
              </label>
              <select
                value={maxFollowups}
                onChange={(e) => setMaxFollowups(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value={0}>0 (Straight through)</option>
                <option value={1}>1 follow-up if brief (Recommended)</option>
                <option value={2}>Up to 2 follow-ups (In-depth)</option>
              </select>
            </div>
          </div>

          {/* Privacy, Speech & Camera Disclosures */}
          <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-2.5">
            <h4 className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              <span>Academic Transparency & Privacy Declarations</span>
            </h4>
            <div className="space-y-1.5 text-[11px] text-slate-400 leading-relaxed">
              <p>
                • <strong className="text-slate-300">Facial Video Isolation:</strong> Webcam frames are analyzed locally in browser memory by our own custom ONNX model. Video NEVER leaves your device.
              </p>
              <p>
                • <strong className="text-slate-300">Speech & Transcripts:</strong> Your spoken answers are transcribed using your browser's Web Speech API and sent to the LLM backend strictly as text transcripts to generate interview questions and feedback.
              </p>
              <p>
                • <strong className="text-slate-300">Scientific Framing:</strong> In accordance with Barrett et al. (2019), facial reaction metrics are heuristic proxies for delivery composure, not psychological assessments.
              </p>
            </div>

            <label className="flex items-start gap-2.5 pt-2 border-t border-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={hasAcknowledgedConsent}
                onChange={(e) => setHasAcknowledgedConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-700 text-emerald-500 focus:ring-emerald-400"
              />
              <span className="text-xs text-slate-300">
                I acknowledge the disclosures above and agree to begin the practice video interview.
              </span>
            </label>
          </div>

          {/* Action Row */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <button
              type="button"
              onClick={onOpenInsights}
              className="text-xs text-slate-400 hover:text-white underline underline-offset-4 transition-colors"
            >
              Examine ML Model Weights & Benchmark Results →
            </button>

            <button
              type="submit"
              disabled={!hasAcknowledgedConsent}
              className={`w-full sm:w-auto px-6 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                hasAcknowledgedConsent
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-md cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Video className="w-4 h-4" />
              <span>Join Interview Video Call</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
