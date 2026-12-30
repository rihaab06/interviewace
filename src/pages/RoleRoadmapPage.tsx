import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Circle,
  Compass,
  Lock,
  Play,
  Shield,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CareerLevel, UserRoleDetail, fetchMyRoleDetail } from '../utils/rolesApi';

export const RoleRoadmapPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRoleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) return;
      setLoading(true);
      setError('');
      try {
        const detail = await fetchMyRoleDetail(id);
        if (active) setRole(detail);
      } catch (err: any) {
        if (active) setError(err?.message || 'Could not load job role roadmap.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [id]);

  const launchInterview = (level: CareerLevel, topic: string) => {
    if (!role) return;
    navigate('/practice', {
      state: {
        interviewConfig: {
          roleId: role.id,
          role: role.role_name,
          topic,
          difficulty: level,
          numQuestions: 3,
          maxFollowups: 1,
          returnTo: `/roles/${role.id}`,
        },
      },
    });
  };

  if (loading) {
    return (
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-12 text-sm text-slate-400">
        Loading your role roadmap…
      </div>
    );
  }

  if (error || !role) {
    return (
      <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 py-12 space-y-4">
        <div className="flex items-center gap-2.5 p-4 rounded-xl border border-red-900/80 bg-red-950/50 text-xs text-red-200">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error || 'Job role not found.'}</span>
        </div>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Dashboard</span>
        </Link>
      </div>
    );
  }

  // Pick recommended next topic on current_level (first uncovered, else first topic)
  const currentBlock =
    role.roadmap_levels.find((b) => b.level === role.current_level) || role.roadmap_levels[0];
  const nextTopic =
    currentBlock?.topics.find((t) => !t.covered)?.topic ||
    currentBlock?.topics[0]?.topic ||
    'Core Concepts';

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Breadcrumb & Primary CTA Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="space-y-1.5">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {role.role_name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>Current level: <strong className="text-emerald-400">{role.current_level}</strong></span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {role.progress_percent.toFixed(0)}% prepared ({role.covered_topics}/{role.total_topics} topics)
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{role.sessions_count} sessions</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => launchInterview(role.current_level, nextTopic)}
          className="inline-flex items-center gap-2 px-5 py-3 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start md:self-auto cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Start practice interview ({role.current_level}: {nextTopic})</span>
        </button>
      </div>

      {/* Graphical 4-Level Journey Map */}
      <section className="border border-slate-800 bg-slate-900/50 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">Preparation Journey Roadmap</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Cover all topics at ≥{role.progression_rules.topic_pass_score}% and reach a ≥
              {role.progression_rules.level_completion_avg_score}% recent average to unlock the next level.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Questions scale automatically from {role.current_level} level
          </span>
        </div>

        {/* Connected Horizontal Visual Path (Desktop) / Stepped Nodes */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 relative">
          {role.roadmap_levels.map((block, idx) => {
            const isCompleted = block.status === 'Completed';
            const isCurrent = block.status === 'Current';
            const isLocked = block.status === 'Locked';

            return (
              <div key={block.level} className="relative flex flex-col">
                {/* Connector line between milestone nodes on desktop */}
                {idx < role.roadmap_levels.length - 1 && (
                  <div
                    aria-hidden="true"
                    className={`hidden sm:block absolute top-5 left-[calc(50%+22px)] right-[calc(-50%+22px)] h-0.5 ${
                      isCompleted ? 'bg-emerald-400' : 'bg-slate-800'
                    }`}
                  />
                )}

                <div className="flex sm:flex-col items-center sm:text-center gap-3 sm:gap-2.5">
                  <div
                    className={`w-10 h-10 rounded-full border-2 flex items-center justify-center shrink-0 z-10 ${
                      isCompleted
                        ? 'bg-emerald-400/15 border-emerald-400 text-emerald-400'
                        : isCurrent
                          ? 'bg-sky-400/15 border-sky-400 text-sky-300'
                          : 'bg-slate-950 border-slate-800 text-slate-500'
                    }`}
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : isCurrent ? (
                      <Compass className="w-5 h-5" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                  </div>

                  <div>
                    <div className="text-xs font-mono text-slate-400">Stage 0{idx + 1}</div>
                    <div
                      className={`text-sm font-bold ${
                        isLocked ? 'text-slate-500' : 'text-white'
                      }`}
                    >
                      {block.level}
                    </div>
                    <div
                      className={`text-xs mt-0.5 font-medium ${
                        isCompleted
                          ? 'text-emerald-400'
                          : isCurrent
                            ? 'text-sky-300'
                            : 'text-slate-500'
                      }`}
                    >
                      {block.status} ·{' '}
                      <span className="font-mono tabular-nums">
                        {block.covered_count}/{block.total_count}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Detailed Level-by-Level Topics Trail */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-white">Topics by Level</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {role.roadmap_levels.map((block, idx) => {
            const isCompleted = block.status === 'Completed';
            const isCurrent = block.status === 'Current';
            const isLocked = block.status === 'Locked';

            return (
              <div
                key={block.level}
                className={`border rounded-xl p-5 space-y-4 ${
                  isCurrent
                    ? 'border-sky-500/60 bg-slate-900/80'
                    : isCompleted
                      ? 'border-emerald-800/60 bg-slate-900/60'
                      : 'border-slate-800/80 bg-slate-950/60 opacity-80'
                }`}
              >
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
                  <div>
                    <div className="text-xs font-mono text-slate-400">
                      Level 0{idx + 1} · {block.status}
                    </div>
                    <h3 className="text-lg font-bold text-white mt-0.5">{block.level}</h3>
                  </div>

                  <div className="text-right text-xs font-mono tabular-nums">
                    <div className="text-white font-semibold">
                      {block.covered_count} / {block.total_count} covered
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      {block.recent_avg !== null
                        ? `Recent avg: ${block.recent_avg}%`
                        : 'No sessions yet'}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {block.topics.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-950 border border-slate-800/80"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {t.covered ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : isLocked ? (
                          <Lock className="w-4 h-4 text-slate-600 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-medium truncate ${
                              isLocked ? 'text-slate-500' : 'text-slate-100'
                            }`}
                          >
                            {t.topic}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {t.best_score > 0 ? `Best: ${t.best_score.toFixed(0)}%` : 'Not attempted'}
                          </div>
                        </div>
                      </div>

                      {!isLocked ? (
                        <button
                          type="button"
                          onClick={() => launchInterview(block.level, t.topic)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 hover:border-emerald-400 hover:text-emerald-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {t.covered ? 'Practice again' : 'Practice'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-600 whitespace-nowrap shrink-0">
                          Locked
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Score Over Time Chart & Facial Delivery Signal History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Score Over Time (Recharts) */}
        <section className="border border-slate-800 bg-slate-900/60 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Content Score Over Time</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                4-dimension rubric score (0–100%) across completed sessions
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Target ≥ {role.progression_rules.level_completion_avg_score}%
            </span>
          </div>

          {role.score_history.length === 0 ? (
            <div className="h-56 rounded-lg border border-dashed border-slate-800 bg-slate-950/50 flex flex-col items-center justify-center text-center p-6">
              <p className="text-sm font-medium text-slate-300">No session scores recorded yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Complete your first practice interview above to plot your progress curve.
              </p>
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={role.score_history} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="session_number"
                    stroke="#64748b"
                    fontSize={11}
                    tickFormatter={(v) => `S${v}`}
                  />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                    formatter={(val: any) => [`${val}%`, 'Content Score']}
                    labelFormatter={(label, payload) => {
                      const pt = payload?.[0]?.payload;
                      return pt ? `Session ${label} · ${pt.level}: ${pt.topic}` : `Session ${label}`;
                    }}
                  />
                  <ReferenceLine
                    y={role.progression_rules.topic_pass_score}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                  />
                  <ReferenceLine
                    y={role.progression_rules.level_completion_avg_score}
                    stroke="#10b981"
                    strokeDasharray="4 4"
                  />
                  <Line
                    type="monotone"
                    dataKey="content_score"
                    stroke="#34d399"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#34d399' }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Facial Delivery Signal History (Strictly Informative) */}
        <section className="border border-slate-800 bg-slate-900/60 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Facial Delivery Signal History</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Heuristic delivery distribution from our local ONNX model (does not affect pass/fail)
              </p>
            </div>
          </div>

          {role.facial_history.length === 0 ? (
            <div className="h-40 rounded-lg border border-dashed border-slate-800 bg-slate-950/50 flex flex-col items-center justify-center text-center p-6">
              <p className="text-sm font-medium text-slate-300">No delivery history yet</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Aggregate delivery signal summaries appear here after each camera session.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
              {[...role.facial_history].reverse().map((item) => {
                const eng = Number(item.facial_summary.engaged_pct ?? 0);
                const nerv = Number(item.facial_summary.nervous_pct ?? 0);
                const dis = Number(item.facial_summary.disengaged_pct ?? 0);
                return (
                  <div
                    key={item.session_id}
                    className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white truncate">
                        {item.level} · {item.topic}
                      </span>
                      <span className="text-slate-400 font-mono shrink-0">
                        {item.facial_summary.dominant_signal || 'Observed'}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400 tabular-nums">
                      <span className="text-emerald-400">Engaged: {eng.toFixed(0)}%</span>
                      <span className="text-amber-300">Nervous: {nerv.toFixed(0)}%</span>
                      <span className="text-indigo-300">Disengaged: {dis.toFixed(0)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-start gap-2 pt-3 border-t border-slate-800 text-[11px] text-slate-400 leading-relaxed">
            <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
            <span>{role.facial_disclaimer}</span>
          </div>
        </section>
      </div>
    </div>
  );
};
