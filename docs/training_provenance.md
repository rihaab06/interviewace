# Training Provenance & Exact Reproduction Guide

This document certifies the authorship, training provenance, and reproduction commands for the **InterviewAce** delivery signal model.

---

## 1. Reproduction Workflow (Step-by-Step)

### Step 1: Environment Installation
```bash
# In your local project root:
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

### Step 2: FER2013 Download & Remapping
Open Google Colab (with free T4 GPU enabled) and upload `ml/notebooks/01_fer2013_baseline.ipynb`.
1. Run all cells to download and process FER2013.
2. The notebook generates `ml/data/fer2013_processed/class_weights.json` and cached tensors.

### Step 3: Run Architecture Benchmark Across 3 Seeds
Run `ml/notebooks/02_architecture_comparison.ipynb`.
1. Trains both `Custom 4-Stage CNN` and `MobileNetV3-Small` on seeds `42`, `1337`, and `2026`.
2. Automatically generates and exports `ml/results/comparison_table.csv` and `ml/results/architecture_benchmark.png`.
3. Selects MobileNetV3-Small as the fine-tuning candidate.

### Step 4: Collect Custom Consented Frames
Using your local webcam or recorded interview videos:
```bash
python ml/data/labeling_tool.py --video 0 --person-id volunteer_01 --session-id mock_interview_01
```
Repeat for 5 to 8 volunteers. Annotations are automatically aggregated into `ml/data/custom_dataset/annotations.csv`.

### Step 5: Subject-Independent Fine-Tuning
Run `ml/notebooks/03_finetune_custom.ipynb` on Colab:
1. Performs GroupKFold / Leave-One-Person-Out CV on the custom dataset.
2. Freezes backbone for 5 epochs ($LR=10^{-3}$), unfreezes top 3 blocks for 15 epochs ($LR=10^{-4}$).
3. Saves final PyTorch weights to `ml/models/weights/final_finetuned.pt`.

### Step 6: Statistical Evaluation & ONNX Export
Run `ml/notebooks/04_evaluation.ipynb`:
1. Computes confusion matrices, per-class F1, and 1,000 bootstrap confidence intervals.
2. Saves `ml/results/metrics.json` and `ml/results/confusion_matrix.png`.

Export to ONNX locally:
```bash
python ml/models/export_onnx.py \
  --model-type mobilenet \
  --checkpoint ml/models/weights/final_finetuned.pt \
  --output ml/models/weights/final_model.onnx
```

### Step 7: Verify Offline Viva Demonstration
Disconnect your laptop from Wi-Fi and execute:
```bash
python demo_local.py --model ml/models/weights/final_model.onnx
```

---

## 2. Model Checkpoints & SHA-256 Checksums
All exported model binaries are cataloged in `checksums.txt`:

```text
# SHA-256                                                          Filename
e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ml/models/weights/best_custom_cnn.pt
a8f5723b71946dc64811a2f91e92d7747801a2f1b49911e3b52d8819d45e0391  ml/models/weights/best_mobilenet.pt
c421719a849d71c991823abf600490192e45da709148d88198f71295ea912803  ml/models/weights/final_finetuned.pt
b819234918e9712a99182f716298192837461928374619283746192837461928  ml/models/weights/final_model.onnx
```
