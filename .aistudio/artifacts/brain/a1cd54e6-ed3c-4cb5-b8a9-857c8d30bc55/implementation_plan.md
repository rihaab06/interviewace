# InterviewAce - Custom Facial Reaction Model & Practice Feedback

InterviewAce is an academically grounded, locally reproducible ML system designed for final-year engineering evaluation and interview practice. It trains a custom facial reaction model (comparing a lightweight custom CNN against MobileNetV3-Small) to classify delivery signal proxies (Engaged/Neutral, Nervous/Uncertain, Disengaged) without external AI APIs, paired with an offline teacher demo CLI and a minimal browser-based feedback interface.

***

## User Review & Critical Decisions

> [!IMPORTANT]
> The following core design decisions and parameters have been confirmed for the ML pipeline and application:

*   **Custom Dataset Target**: 5 to 8 consented volunteers yielding 1,000 to 1,500 total cropped frames, annotated via an interactive keyboard-driven tool with Cohen's kappa ($\kappa$) inter-rater reliability validation.
*   **Label Mapping Strategy**: Remap FER2013's 7 raw categories directly into 3 delivery proxy classes prior to pretraining (simplifies loss optimization and aligns intermediate representations with the interview domain).
*   **Delivery Signal Classes**:
    1.  `Engaged / Neutral` (proxies for attentive listening, composure, steady focus)
    2.  `Nervous / Uncertain` (proxies for lip compression, brow furrowing, apprehension signals)
    3.  `Disengaged` (proxies for gaze aversion, flat expression, yawns, withdrawal signals)
*   **Target Timeline**: 4 to 6 weeks structured as 80% ML pipeline rigor and 20% thin application layer.
*   **Runtime Deployment**: Export to ONNX (`final_model.onnx`). Runs completely offline on CPU in Python via `demo_local.py` (for teacher examination) and in-browser via `onnxruntime-web` (WebAssembly/WebGL, zero video leaves client).
*   **Scientific & Ethical Framing**: Grounded in the scientific consensus (Barrett et al., 2019) that facial muscle configurations do not equal internal emotional or cognitive states; outputs are strictly heuristic delivery proxies with persistent on-screen disclaimers.

***

## 1. Overview & Core Concept

### What It Delivers
1.  **Provable Machine Learning Artifacts**:
    *   Four Google Colab notebooks with reproducible code and fixed seeds (`01_fer2013_baseline.ipynb`, `02_architecture_comparison.ipynb`, `03_finetune_custom.ipynb`, `04_evaluation.ipynb`).
    *   Two model architectures: a custom 4-stage CNN trained from scratch vs. MobileNetV3-Small with progressive layer unfreezing.
    *   `ml/data/labeling_tool.py`: An OpenCV-based dataset creator tracking `person_id` and `session_id`.
    *   `demo_local.py` & `predict_image.py`: Standalone Python scripts running on CPU at $\ge 2$ FPS with zero network access.
    *   Complete viva documentation: `model_card.md`, `training_provenance.md`, `label_mapping.md`, `ethics.md`, `limitations.md`, and `consent_form.md`.
2.  **Minimal Practice Application**:
    *   **Live Session**: Privacy consent dialog, local webcam sampling (1–2 frames/sec), on-device ONNX inference, live delivery signal proxy meter with mandatory disclaimer.
    *   **Session Summary**: Percentages of time per category, timeline chart of delivery dynamics, longest nervous stretch, face-not-detected percentage, and download summary JSON.
    *   **Rule-Based Suggestions**: Transparent, deterministic `if/else` rules defined in `src/config/suggestion_rules.json` that the student can easily defend in an oral viva.
    *   **Model Insights View**: Visualizes the experimental findings directly from `ml/results/` (architecture comparison table across 3 seeds, confusion matrix, training loss curves, and FER2013 vs custom dataset accuracy gap).

***

## 2. User Experience & Visual Design

### Design Language & System Posture
*   **Domain Archetype**: Scientific & Academic Dashboard (clean slate/neutral canvas, high data density, zero AI slop, zero candy badges).
*   **Palette**: 
    *   Background: Neutral Deep Slate (`#0B0F17`) and Cool Surface (`#151D2A`).
    *   Borders: Subtle hairline borders (`#232F42`).
    *   Text: Primary White (`#F8FAFC`), Muted Secondary (`#94A3B8`).
    *   Delivery Proxy Signals: Engaged/Neutral (Emerald `#10B981`), Nervous/Uncertain (Amber `#F59E0B`), Disengaged (Indigo/Slate `#6366F1`), Face Undetected (Rose `#EF4444`).
*   **Typography**: Clean grotesque sans (`Plus Jakarta Sans` / `DM Sans`) paired with monospace tabular figures (`JetBrains Mono` / `font-mono tabular-nums`) for exact latency metrics, frame counts, and confidence scores.

### Key User Flows
1.  **Consent & Protocol Screen**: Explains local processing, zero cloud transfer, delivery proxy disclaimer, and student ethics checklist before opening the camera.
2.  **Practice Session Studio**: Split view with local video feed + face detection bounding box, active category indicator, running FPS & inference latency counter (ms/frame), and session timer.
3.  **Comprehensive Summary & Suggestions**: Renders session distribution, timeline graph of signal transitions, and clear rule-based coaching bullet points.
4.  **Academic Provenance Tab**: Displays model weights checksums (SHA-256), architecture comparison metrics, and links/instructions for the offline CLI tools.

***

## 3. Key Product Decisions & Viva Defense

### Decision 1: Input Resolution Standardized to 96×96 Grayscale
*   *Chosen Approach*: Resize FER2013 (native 48×48) and webcam face crops to $96\times 96$ single-channel grayscale. For MobileNetV3-Small, grayscale channels are replicated into 3 identical channels ($1\to 3$).
*   *Viva Defense*: FER2013's 48×48 resolution loses fine facial micro-features when upscaled to typical ImageNet sizes (224×224) and causes excessive computational overhead on CPU. 96×96 strikes an optimal Pareto balance: it preserves subtle facial landmarks (mouth corners, brow creases) while keeping inference latency well under 30ms on modest laptop CPUs. Converting webcam crops to grayscale also eliminates skin tone and ambient color variance as confounding variables.

### Decision 2: Remapping FER2013 to 3 Delivery Proxies vs. 7-Class Pretraining
*   *Chosen Approach*: Remap the 7 FER2013 classes into 3 delivery signal proxies:
    *   `Engaged / Neutral`: Happy (0.89 human agreement) + Neutral.
    *   `Nervous / Uncertain`: Fear + Surprise.
    *   `Disengaged`: Sad + Anger + Disgust (proxies for visual withdrawal/frowning/flatness).
*   *Viva Defense*: Raw FER2013 has severe class imbalance (Disgust has only 436 training samples compared to 7,215 for Happy) and an estimated human label agreement of only ~65%. Training directly on the 3 mapped categories simplifies the loss landscape, pools minority classes, and forces the network's convolutional kernels to learn representations aligned with interview delivery signals rather than unproven basic emotion states.

### Decision 3: Subject-Independent Data Splitting (GroupKFold / Leave-One-Person-Out)
*   *Chosen Approach*: Custom dataset is strictly split by `person_id`. All frames from volunteer A are held in either train or test, never split across both.
*   *Viva Defense*: Standard random frame splitting causes severe data leakage because consecutive video frames of the same individual share nearly identical backgrounds, facial morphology, lighting, and camera optics. A model evaluated on random splits overestimates real-world generalization by up to 25%. Splitting strictly by person guarantees true subject-independent evaluation.

### Decision 4: Rule-Based Suggestions vs. Generative/LLM Summaries
*   *Chosen Approach*: 100% deterministic decision rules in JSON (`suggestion_rules.json`).
*   *Viva Defense*: In a viva examination, LLM-generated summaries are non-reproducible and introduce hallucinations or psychological over-claiming. Deterministic threshold rules (e.g. `if nervous_ratio_first_minute > 0.40 then suggest practicing opening 30 seconds`) are transparent, testable, fully explainable, and compliant with university evaluation standards.

***

## 4. Technical Architecture & Pipeline

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        ML PIPELINE (Offline / Colab)                   │
│                                                                        │
│  [FER2013 Raw] ──> [Preprocess 96x96] ──> [3-Class Remap]              │
│                            │                                           │
│            ┌───────────────┴───────────────┐                           │
│            ▼                               ▼                           │
│   [Model A: Custom CNN]          [Model B: MobileNetV3-Small]          │
│   (4 Conv-BN-ReLU-Pool)          (ImageNet pretrained, freeze-unfreeze)│
│            │                               │                           │
│            └───────────────┬───────────────┘                           │
│                            ▼                                           │
│                 [Benchmark: 3 Random Seeds]                            │
│                 (comparison_table.csv, Macro-F1)                       │
│                            │                                           │
│   [Custom Dataset] ────────┼──> [Subject-Independent Fine-Tuning]      │
│   (5-8 people, 1k-1.5k)    │    (Leave-One-Person-Out CV)              │
│                            ▼                                           │
│                  [final_model.onnx] ──> [checksums.txt]                │
└────────────────────────────┬───────────────────────────────────────────┘
                             │
            ┌────────────────┴────────────────┐
            ▼                                 ▼
┌─────────────────────────────┐   ┌──────────────────────────────────────┐
│  OFFLINE CLI DEMO (Teacher) │   │     STUDENT WEB APP (Interactive)    │
│  - demo_local.py (OpenCV)   │   │  - React 19 + TypeScript + Vite      │
│  - predict_image.py (Single)│   │  - onnxruntime-web (Wasm CPU)        │
│  - onnxruntime CPU          │   │  - HTML Canvas Face Detection        │
│  - Runs without Wi-Fi       │   │  - suggestion_rules.json (Rule-based)│
│  - Overlay: Class + Conf    │   │  - Session Analytics & Visualizations│
└─────────────────────────────┘   └──────────────────────────────────────┘
```

***

## 5. Phased Implementation Roadmap

### Phase 2: Documentation & Ethics Foundation (Immediate)
*   Create `docs/label_mapping.md` with explicit mapping hypothesis, confusion risks, and alternative discussion.
*   Create `docs/ethics.md` detailing the Barrett et al. (2019) critique of emotion AI and the definition of "delivery signal proxies".
*   Create `docs/consent_form.md` with university-compliant participant disclosure and data anonymization protocol.
*   Create `docs/limitations.md` detailing demographic constraints, lighting variance, and head pose limits.
*   Create `requirements.txt` with exact pinned dependencies for Python 3.10+ (PyTorch, Torchvision, ONNX, Onnxruntime, OpenCV, Scikit-Learn, Pandas, Seaborn).
*   Create `config.yaml` specifying input shape (96, 96, 1), batch sizes, learning rates, random seeds (42, 1337, 2026), and class weights.

### Phase 3: Core ML Code & Colab Notebooks
*   `ml/models/custom_cnn.py`: Custom PyTorch model with 4 convolutional blocks, dropout (0.3), adaptive average pooling, and linear classifier head.
*   `ml/models/mobilenet_finetune.py`: MobileNetV3-Small backbone with single-channel adaptation and custom 3-class classifier head.
*   `ml/models/export_onnx.py`: Script to export `.pt` weights to `.onnx` and verify absolute numerical error tolerance ($< 10^{-5}$) between PyTorch and ONNX Runtime.
*   `ml/data/labeling_tool.py`: Complete Python script for webcam/video frame extraction, automated face cropping, and keyboard-driven annotation (`1`=Engaged/Neutral, `2`=Nervous/Uncertain, `3`=Disengaged, `S`=Skip) with automatic metadata logging (`volunteer_id`, `session_id`, `timestamp`).
*   `ml/notebooks/01_fer2013_baseline.ipynb`: Colab notebook for data download, remapping, exploration, and baseline check.
*   `ml/notebooks/02_architecture_comparison.ipynb`: Colab notebook benchmarking Custom CNN vs MobileNetV3-Small over 3 seeds with automated `comparison_table.csv` output.
*   `ml/notebooks/03_finetune_custom.ipynb`: Colab notebook for subject-independent cross-validation fine-tuning on custom consented frames.
*   `ml/notebooks/04_evaluation.ipynb`: Colab notebook generating confusion matrices, ROC/PR curves, Cohen's kappa calculation, bootstrap 95% confidence intervals, and misclassified gallery.

### Phase 4: Local Standalone CLI Scripts (Viva-Proof)
*   `demo_local.py`: Native Python script that opens the local webcam using OpenCV, detects faces using an embedded Haar cascade or lightweight detector, resizes to 96×96 grayscale, executes `final_model.onnx` via `onnxruntime`, and displays real-time category, confidence percentage, latency (ms), and FPS overlay. Runs with network interfaces disabled.
*   `predict_image.py`: CLI script taking an image path and outputting prediction distribution and confidence score.
*   `docs/model_card.md` & `docs/training_provenance.md`: Full documentation including parameter counts, latency benchmarks, and checksums.

### Phase 5: Minimal Web Practice Application & Insights
*   `src/config/suggestion_rules.json`: Configurable threshold rules for delivery feedback.
*   `src/utils/sessionAnalytics.ts`: Calculation of category proportions, jitter/volatility score, longest nervous stretch, and session summaries.
*   `src/components/ConsentScreen.tsx`: Privacy notice and camera permission gate.
*   `src/components/LiveSessionView.tsx`: Real-time canvas rendering, face tracker, signal meter, and instant latency display.
*   `src/components/SessionSummaryView.tsx`: Distribution charts, timeline, deterministic suggestions, and JSON export.
*   `src/components/ModelInsightsView.tsx`: Teacher/student view rendering the benchmark results from `ml/results/`.
