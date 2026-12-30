# Scientific Rationale & Taxonomy Mapping: FER2013 to Delivery Signal Proxies

## 1. Context & The "Emotion Recognition" Fallacy
In academic computer vision, early datasets like FER2013 (Goodfellow et al., 2013) labeled facial expressions using Ekman's six "basic emotions" (Anger, Disgust, Fear, Happy, Sad, Surprise) plus Neutral. However, as demonstrated conclusively by Barrett et al. (2019) in their landmark consensus paper *"Emotional States and Facial Expressions: A Review of the Evidence"*, there is no 1:1 physiological or biological fingerprint between a discrete facial muscle configuration (e.g., brow furrow or smile) and an internal psychological state.

In an interview context, asserting that a candidate is "feeling disgust" or "feeling depressed" is both scientifically inaccurate and ethically unacceptable. Instead, **InterviewAce** defines its output categories strictly as **"Heuristic Delivery Signal Proxies"**—visible behavioral patterns that interviewers and presentation coaches use as cues for conversational presence and delivery.

---

## 2. FER2013 Label Characteristics & Weaknesses
FER2013 contains 35,887 grayscale images ($48\times 48$). Before training, an engineering candidate must understand the structural flaws of this dataset:
1. **Low Human Agreement**: Human annotator agreement on raw FER2013 is estimated at only $\approx 65\% \pm 5\%$.
2. **Severe Class Imbalance**:
   * Happy: 8,989 samples ($\approx 25\%$)
   * Neutral: 6,198 samples ($\approx 17\%$)
   * Sad: 6,077 samples ($\approx 17\%$)
   * Fear: 5,121 samples ($\approx 14\%$)
   * Angry: 4,953 samples ($\approx 14\%$)
   * Surprise: 4,002 samples ($\approx 11\%$)
   * Disgust: 547 samples ($\approx 1.5\%$)
3. **Low Native Resolution**: $48\times 48$ pixels causes loss of eyelid, pupil, and micro-muscle details.
4. **Watermarks & Artifacts**: Many images were web-scraped with subtle text, bounding box artifacts, and variable cropping.

---

## 3. The 3-Class Delivery Signal Mapping Hypothesis

To make FER2013 useful as a pretraining transfer dataset for professional interview simulations, we map the 7 noisy classes into 3 coherent delivery signals:

| Original FER2013 Class | Target Delivery Signal Proxy | Functional & Behavioral Rationale in Interviews |
| :--- | :--- | :--- |
| **3: Happy** (8,989) | **0: Engaged / Neutral** | Pleasant rapport, warmth, nodding, active listening. |
| **6: Neutral** (6,198) | **0: Engaged / Neutral** | Composure, focused attention, calm delivery. |
| **2: Fear** (5,121) | **1: Nervous / Uncertain** | Widened eyes, elevated brow, tension, apprehension when answering difficult questions. |
| **5: Surprise** (4,002) | **1: Nervous / Uncertain** | Sudden raised brows, hesitation, momentarily caught off-guard. |
| **0: Angry** (4,953) | **2: Disengaged** | Brow knits, stern tension, or defensive/withdrawn presentation posture. |
| **1: Disgust** (547) | **2: Disengaged** | Wrinkled nose, grimace, rejection cue, visual disconnect. |
| **4: Sad** (6,077) | **2: Disengaged** | Downward gaze, reduced facial animation, lack of enthusiasm, flat affect. |

### Resulting Pretraining Distribution
* **Class 0 (Engaged / Neutral)**: 15,187 samples ($42.3\%$)
* **Class 1 (Nervous / Uncertain)**: 9,123 samples ($25.4\%$)
* **Class 2 (Disengaged)**: 11,577 samples ($32.3\%$)

---

## 4. Viva Defense Points

### Question: "Why didn't you train on 7 classes first and then replace the classification head?"
**Student Defense**:
> *"Training directly on 7 classes forces the network to learn subtle discriminative boundaries between categories with negligible semantic relevance to interviews (such as discriminating 'Disgust'—which has only 547 samples—from 'Anger'). By remapping to 3 delivery proxies prior to pretraining, we collapse these noisy distinctions, solve the severe Disgust minority class deficit, and steer the feature extractor towards the specific macro-signals relevant to interview practice. We validated this by observing that the 3-class pretraining converged with lower training loss variance and higher macro-F1."*

### Question: "Does a smile always mean someone is engaged?"
**Student Defense**:
> *"No. Smiling can also be a nervous tic (the 'nervous smile'). This is an acknowledged limitation of single-frame computer vision and why we explicitly term these 'heuristic delivery signal proxies' rather than psychological truths. Our app mitigates this by computing temporal trends across the entire session rather than diagnosing a single static frame."*
