# Project Limitations & Academic Defense Guide

## 1. Ground Truth Subjectivity & Single-Frame Ambiguity
* **Limitation**: Facial expressions are dynamic temporal events. In a static $96\times 96$ frame, a furrowed brow can represent deep intellectual concentration or intense anxiety.
* **Viva Defense**: *"Because static frames cannot capture conversational temporal context, our system aggregates predictions over continuous time windows (e.g. 30-second rolling averages) and surfaces rule-based feedback on persistent trends rather than isolated momentary frames."*

---

## 2. Dataset Scale & Demographic Diversity
* **Limitation**: While FER2013 provides 35,887 training samples, our custom fine-tuning dataset is modest ($N \approx 1,000 - 1,500$ frames across 5–8 student volunteers). This introduces potential demographic skew toward young adults in university environments.
* **Viva Defense**: *"Collecting larger facial datasets introduces serious ethical and privacy hurdles under human subject research protocols. We prioritized rigorous subject-independent validation (GroupKFold by participant) over raw scale. Our training provenance confirms that the model generalizes across held-out individuals rather than memorizing volunteer facial identities."*

---

## 3. Sensor & Environmental Variance
* **Limitation**: Real-world interview practice takes place in variable settings: poor laptop webcams, backlighting from windows, and non-frontal head angles ($> 30^\circ$ yaw/pitch).
* **Mitigation**:
  * We enforce a **"Face Not Detected"** safeguard: if face detection confidence falls below $70\%$ or yaw exceeds workable angles, the inference pipeline pauses and registers an unconfident frame rather than outputting erroneous delivery signals.
  * Converting frames to single-channel grayscale removes color temperature and ambient room lighting tint.

---

## 4. Construct Validity: Why "Delivery Signal Proxies"
* **Limitation**: An applicant smiling continuously is not necessarily "engaged"; they may be experiencing severe anxiety. Similarly, a candidate looking down may be checking their resume notes, not "disengaged".
* **Viva Defense**: *"We do not claim construct validity for emotional or psychological traits. Our output is strictly defined as an observable visual presentation signal. The application feedback is explicitly phrased in descriptive behavioural language ('your facial presentation showed frequent brow furrows') rather than psychological attribution ('you were nervous')."*
