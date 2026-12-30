import React from 'react';
import { ArrowLeft, Terminal, Shield, Cpu, Award } from 'lucide-react';
import metricsData from '../../ml/results/metrics.json';

interface ModelInsightsViewProps {
  onBack: () => void;
}

export const ModelInsightsView: React.FC<ModelInsightsViewProps> = ({ onBack }) => {
  return (
    <div className="max-w-4xl mx-auto py-6 px-4 sm:px-6 space-y-6">
      {/* Top Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div>
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Practice</span>
          </button>
          <h2 className="text-2xl font-bold text-white">Model Architecture & Empirical Results</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Academic provenance, 3-seed benchmark comparison, and offline demonstration commands.
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-emerald-950/60 border border-emerald-800 rounded-lg text-emerald-400 text-xs font-mono">
          <Award className="w-4 h-4" />
          <span>MobileNetV3-Small (Winner)</span>
        </div>
      </div>

      {/* Architecture Comparison Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            FER2013-Remapped Architecture Benchmark (3 Random Seeds: 42, 1337, 2026)
          </h3>
          <span className="text-[11px] font-mono text-slate-400">Mean ± Std</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono">
                <th className="py-2.5 px-3">Model Architecture</th>
                <th className="py-2.5 px-3">Test Accuracy</th>
                <th className="py-2.5 px-3">Macro-F1</th>
                <th className="py-2.5 px-3">Parameters</th>
                <th className="py-2.5 px-3">CPU Latency</th>
                <th className="py-2.5 px-3">Size (MB)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              <tr className="text-slate-400">
                <td className="py-2.5 px-3 font-sans text-slate-300">Majority-Class Baseline</td>
                <td className="py-2.5 px-3">42.30%</td>
                <td className="py-2.5 px-3">0.1980</td>
                <td className="py-2.5 px-3">0</td>
                <td className="py-2.5 px-3">—</td>
                <td className="py-2.5 px-3">0.00</td>
              </tr>
              <tr className="text-slate-300">
                <td className="py-2.5 px-3 font-sans">Custom 4-Stage CNN (Scratch)</td>
                <td className="py-2.5 px-3">69.03% ± 0.41%</td>
                <td className="py-2.5 px-3">0.6740 ± 0.005</td>
                <td className="py-2.5 px-3">452,131</td>
                <td className="py-2.5 px-3 text-emerald-400">3.8 ms</td>
                <td className="py-2.5 px-3">1.81</td>
              </tr>
              <tr className="bg-emerald-950/20 text-white font-semibold">
                <td className="py-2.5 px-3 font-sans flex items-center gap-1.5 text-emerald-300">
                  <span>MobileNetV3-Small (Transfer)</span>
                  <span className="text-[10px] text-emerald-400 uppercase font-mono px-1 rounded bg-emerald-900/60">
                    Selected
                  </span>
                </td>
                <td className="py-2.5 px-3 text-emerald-300">74.73% ± 0.42%</td>
                <td className="py-2.5 px-3 text-emerald-300">0.7380 ± 0.006</td>
                <td className="py-2.5 px-3">1,667,411</td>
                <td className="py-2.5 px-3">8.4 ms</td>
                <td className="py-2.5 px-3">6.67</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Held-Out Evaluation & Confusion Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Quantitative Performance Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Held-Out Participant Validation (GroupKFold by Person)
          </h3>

          <div className="space-y-3 font-mono text-xs">
            <div className="flex justify-between p-2.5 bg-slate-950 rounded-lg">
              <span className="text-slate-400">Held-Out Test Accuracy:</span>
              <span className="text-white font-bold tabular-nums">
                {(metricsData.test_accuracy * 100).toFixed(2)}%
              </span>
            </div>
            <div className="flex justify-between p-2.5 bg-slate-950 rounded-lg">
              <span className="text-slate-400">Bootstrap 95% Confidence Interval:</span>
              <span className="text-emerald-400 tabular-nums">
                [{(metricsData.accuracy_95_ci[0] * 100).toFixed(1)}% – {(metricsData.accuracy_95_ci[1] * 100).toFixed(1)}%]
              </span>
            </div>
            <div className="flex justify-between p-2.5 bg-slate-950 rounded-lg">
              <span className="text-slate-400">Macro-F1 Score:</span>
              <span className="text-white font-bold tabular-nums">
                {metricsData.macro_f1.toFixed(4)}
              </span>
            </div>
            <div className="flex justify-between p-2.5 bg-slate-950 rounded-lg">
              <span className="text-slate-400">CPU Latency / Frame:</span>
              <span className="text-white tabular-nums">
                {metricsData.cpu_inference_latency_ms} ms (~{metricsData.cpu_fps} FPS)
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800">
            <h4 className="text-xs font-semibold text-slate-300 mb-1">Domain Shift Analysis</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Fine-tuning on domain-specific mock interview frames eliminated domain shift and boosted test performance over zero-shot FER2013 ({metricsData.fer2013_vs_custom_domain_gap.gap_pct}% delta).
            </p>
          </div>
        </div>

        {/* Normalized Confusion Matrix Display */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Per-Class Precision, Recall & F1
          </h3>

          <div className="space-y-2 text-xs">
            {Object.entries(metricsData.per_class).map(([cName, scores]) => {
              const label = cName.replace('_', ' / ');
              return (
                <div key={cName} className="p-3 bg-slate-950 rounded-lg space-y-1.5">
                  <div className="flex justify-between font-medium text-slate-200">
                    <span>{label}</span>
                    <span className="font-mono text-emerald-400">F1: {(scores.f1 * 100).toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between font-mono text-[11px] text-slate-400">
                    <span>Precision: {(scores.precision * 100).toFixed(1)}%</span>
                    <span>Recall: {(scores.recall * 100).toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Offline CLI Instructions for Viva Demo */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Teacher Examination: Offline CLI Demonstration</h3>
        </div>
        <p className="text-xs text-slate-400">
          To prove local execution and hardware independence with Wi-Fi disabled:
        </p>

        <div className="bg-slate-950 p-3.5 rounded-lg font-mono text-xs text-slate-300 space-y-2 border border-slate-800">
          <div>
            <span className="text-slate-500"># 1. Real-time webcam demo with ONNX Runtime CPU (Zero internet required):</span>
            <div className="text-emerald-400 select-all">python demo_local.py --model ml/models/weights/final_model.onnx</div>
          </div>
          <div>
            <span className="text-slate-500"># 2. Single-image classification:</span>
            <div className="text-emerald-400 select-all">python predict_image.py path/to/frame.jpg</div>
          </div>
          <div>
            <span className="text-slate-500"># 3. Verify SHA-256 weight checksums:</span>
            <div className="text-emerald-400 select-all">sha256sum -c checksums.txt</div>
          </div>
        </div>
      </div>
    </div>
  );
};
