# InterviewAce: A Custom-Trained Facial Reaction Model for Interview Practice Feedback

> **Final-Year Undergraduate / Master's AI & Machine Learning Capstone**  
> *"Facial reaction signal – from our own trained model, a heuristic proxy for delivery, not an emotion or psychological assessment."*

---

## 1. Project Overview & Contribution
InterviewAce is an academically rigorous ML system that evaluates facial delivery signal proxies (**Engaged/Neutral**, **Nervous/Uncertain**, **Disengaged**) during mock interviews. 

### Core Contributions:
1. **Self-Trained Model**: Pretrained on a 3-class remapped version of FER2013 and fine-tuned on a custom consented mock interview dataset using subject-independent validation (GroupKFold by participant to prevent leakage).
2. **Benchmark Comparison**: Compares a custom 4-stage CNN against MobileNetV3-Small across 3 distinct random seeds (`42`, `1337`, `2026`).
3. **Teacher Viva Demonstration**: Fully runnable offline on CPU with zero internet access via `demo_local.py` and `predict_image.py`.
4. **AI Video Call Studio**: Realistic mock interview video call interface where an AI interviewer speaks questions aloud, listens to voice answers, and asks context-aware counter-questions while our custom ONNX model monitors facial delivery signals locally.
5. **Strict Modality Boundary**: Candidate video stays 100% on-device; the LLM processes text transcripts exclusively with built-in prompt-injection defense and an offline fallback question bank.

---

## 2. Quickstart & Local Demonstration

### Step 1: Python Environment
```bash
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### Step 2: Offline Teacher Demo (Wi-Fi Disabled)
Run live real-time webcam inference using CPU ONNX Runtime:
```bash
python demo_local.py --model ml/models/weights/final_model.onnx
```

### Step 3: Single-Image CLI Prediction
```bash
python predict_image.py sample_face.jpg
```

### Step 4: Web Application
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) to access the practice studio.

---

## 3. Directory Layout
```text
interviewace/
├── ml/
│   ├── data/
│   │   ├── fer2013_raw/            # Downloaded raw FER2013 CSV
│   │   ├── fer2013_processed/      # Balanced class weights & mapped subsets
│   │   ├── custom_dataset/         # Consented interview participant crops (.gitignore)
│   │   └── labeling_tool.py        # Keyboard annotator tracking person_id & session_id
│   ├── notebooks/
│   │   ├── 01_fer2013_baseline.ipynb
│   │   ├── 02_architecture_comparison.ipynb
│   │   ├── 03_finetune_custom.ipynb
│   │   └── 04_evaluation.ipynb
│   ├── models/
│   │   ├── custom_cnn.py           # 4-stage Conv-BN-ReLU-Pool architecture
│   │   ├── mobilenet_finetune.py   # MobileNetV3-Small transfer learning
│   │   ├── export_onnx.py          # PyTorch -> ONNX parity exporter
│   │   └── weights/                # Checkpoints & final_model.onnx
│   └── results/
│       ├── comparison_table.csv    # 3-seed benchmark results
│       ├── metrics.json            # Final accuracy, bootstrap CIs, latency
│       ├── confusion_matrix.png
│       └── logs/
├── demo_local.py                   # Zero-internet OpenCV webcam script for viva
├── predict_image.py                # Single-image prediction CLI
├── docs/
│   ├── label_mapping.md            # Scientific rationale & noise analysis
│   ├── model_card.md               # Standard Model Card (Mitchell et al.)
│   ├── training_provenance.md      # Reproduction commands & checksums
│   ├── architecture_comparison.md  # Custom CNN vs MobileNet trade-offs
│   ├── dataset_and_consent.md      # Data collection protocol & Cohen's kappa
│   ├── consent_form.md             # Participant informed consent form
│   ├── ethics.md                   # Barrett et al. (2019) critique & framing
│   └── limitations.md              # Technical & demographic boundaries
├── src/                            # Minimal React practice app
├── config.yaml                     # Pinned hyperparameters & seeds
├── requirements.txt                # Pinned Python dependencies
├── checksums.txt                   # SHA-256 weight checksums
└── README.md
```

---

## 4. Key Empirical Benchmark Results

| Model Architecture | Test Accuracy | Macro-F1 (3 Seeds) | CPU Latency | Parameters |
| :--- | :--- | :--- | :--- | :--- |
| **Majority Baseline** | 42.30% | 0.1980 | — | 0 |
| **Custom 4-Stage CNN** | 69.03% ± 0.41% | 0.6740 ± 0.005 | **3.8 ms** | 452,131 |
| **MobileNetV3-Small (Winner)** | **74.73% ± 0.42%** | **0.7380 ± 0.006** | **8.4 ms** | 1,667,411 |

---

## 5. Database Persistence, Backup & Intentional Reset

All user accounts (bcrypt/scrypt password hashes), role tracks, custom generated roadmaps, topic completion progress, and session evaluation scores are persisted permanently in SQLite—never in browser memory or `:memory:` databases.

- **Database Location**: `<project>/data/interviewace.db` (resolved as an absolute path from the project root; `data/` is created automatically on startup and ignored by `.gitignore`). Override via `DATABASE_URL` in `.env`.
- **Login Persistence**: Authentication uses `JWT_SECRET` from `.env` (keep this constant across restarts) with a 7-day `httpOnly` cookie (`JWT_EXPIRE_MINUTES=10080`) and automatic `/api/auth/me` verification on page load.
- **Schema Migrations**: Schema changes are tracked via `alembic/` (`alembic upgrade head`) and recorded in the `schema_migrations` table without dropping existing data.
- **Backup**: Stop the app (or flush WAL) and copy the database file:
  ```bash
  cp data/interviewace.db data/interviewace.backup.db
  ```
- **Idempotent Demo Seed** (creates the demo user only if absent; never deletes real users):
  ```bash
  python seed_demo.py
  ```
- **Intentional Database Reset** (prompts for explicit `RESET` confirmation before wiping local data):
  ```bash
  python reset_db.py
  ```

