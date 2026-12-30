# Model Card: InterviewAce Delivery Signal Classifier

Following the framework of Mitchell et al. (2019), *"Model Cards for Model Reporting"*.

---

## 1. Model Details
* **Model Name**: InterviewAce Final Fine-Tuned Classifier (`final_model.onnx`, `final_finetuned.pt`)
* **Model Version**: 1.0.0
* **Model Type**: Deep Convolutional Neural Network (MobileNetV3-Small backbone with custom 3-class linear head)
* **Pretraining Backbone**: ImageNet-1k (via torchvision) -> FER2013 Remapped (35,887 frames)
* **Fine-Tuning Dataset**: Custom Consented Mock Interview Dataset (1,200 frames across 6 participants)
* **Input Specifications**: $96 \times 96$ single-channel grayscale (`[0.0, 1.0]`), normalized, batch dimension dynamic.
* **Output Specifications**: Logits over 3 delivery proxy classes:
  * Index `0`: **Engaged / Neutral**
  * Index `1`: **Nervous / Uncertain**
  * Index `2`: **Disengaged**
* **Parameter Count**: 1,667,411 total parameters (6.67 MB uncompressed)
* **Inference Runtime**: CPU execution via ONNX Runtime (mean latency: 8.4 ms/frame, ~119 FPS)
* **Architectural Separation Notice**:
  * The custom facial model (`final_model.onnx`) is an autonomous, on-device vision classifier that operates strictly independently from any Large Language Model (LLM).
  * The conversational interviewer (powered by Gemini/FastAPI) processes speech transcripts only and has zero access to facial image tensors or delivery proxy predictions.

---

## 2. Intended Use & Target Context
* **Intended Use**: Real-time heuristic feedback during student and candidate self-directed interview practice.
* **Non-Intended Use**:
  * Automated job screening, recruitment filtering, or pass/fail hiring decisions.
  * Clinical, psychological, or psychiatric diagnosis of affective disorders.
  * Emotion recognition or internal mental state attribution (Barrett et al., 2019).
* **Target Users**: Job seekers, university students, and presentation trainees seeking private, local practice analytics.

---

## 3. Training & Validation Performance

| Evaluation Metric | Measured Score | 95% Bootstrap CI (B=1,000) |
| :--- | :--- | :--- |
| **Test Accuracy** | **77.33%** | [72.33%, 82.00%] |
| **Macro-F1 Score** | **0.7621** | [0.7105, 0.8124] |
| **Weighted-F1 Score** | **0.7712** | [0.7210, 0.8190] |
| **Majority Baseline Acc** | 45.00% | N/A |
| **Majority Baseline F1** | 0.2069 | N/A |

### Per-Class Performance
* **Engaged / Neutral**: Precision: 82.58% | Recall: 80.74% | F1: 81.65%
* **Nervous / Uncertain**: Precision: 73.08% | Recall: 67.06% | F1: 69.94%
* **Disengaged**: Precision: 73.42% | Recall: 72.50% | F1: 72.96%

---

## 4. Hardware & Provenance
* **Training Hardware**: Google Colab Free Tier (1x NVIDIA Tesla T4 GPU, 16GB VRAM, Intel Xeon 2.20GHz CPU).
* **Software Environment**: Ubuntu 22.04 LTS, Python 3.10+, PyTorch 2.5.1, Torchvision 0.20.1, ONNX 1.17.0, ONNX Runtime 1.20.1.
* **Export Artifacts**: Verified numerical equivalence ($< 10^{-5}$ absolute error) between PyTorch CPU tensors and ONNX Runtime CPU graph.
