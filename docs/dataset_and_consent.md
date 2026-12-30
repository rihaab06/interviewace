# Custom Dataset Acquisition & Annotation Protocol

## 1. Experimental Setup & Target Metrics
To ensure genuine academic merit and prevent data leakage:
* **Target Size**: 5 to 8 volunteers, 1,000 to 1,500 total labeled frames.
* **Recording Conditions**:
  * Distance: $\approx 50\text{ cm}$ to $70\text{ cm}$ from camera (standard laptop distance).
  * Lighting: Diffuse front/overhead lighting; no extreme backlighting or side shadows.
  * Resolution: Minimum 720p at 30 FPS.
  * Session Duration: 5 to 8 minutes per participant answering 3 standard behavioral interview prompts.

---

## 2. Frame Extraction & Anti-Redundancy Sampling
Video recorded at 30 FPS yields 1,800 frames per minute. Consecutive frames in a video have near-identical pixel values ($\Delta \text{MSE} \approx 0$).
* **Sampling Rule**: Sample only **1 frame every 1.5 seconds** (stride = 45 frames at 30 FPS).
* **Face Detection & Normalization**:
  1. Detect face bounding box using OpenCV Haar Cascade or MediaPipe.
  2. Expand bounding box by a 15% margin to prevent clipping forehead wrinkles and chin movements.
  3. Crop and resize to $96\times 96$ pixels.
  4. Convert to single-channel grayscale (`cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)`).
  5. Save with deterministic metadata naming: `{volunteer_id}_{session_id}_{frame_idx:05d}.jpg`.

---

## 3. Inter-Rater Reliability: Cohen's Kappa ($\kappa$) Protocol
Subjectivity is an inherent challenge in behavioral annotation. To measure annotation reliability:
1. Two independent human annotators label a shared validation set of $N = 150$ randomly sampled frames.
2. Annotators use identical keyboard guidelines:
   * Key `1`: **Engaged / Neutral**
   * Key `2`: **Nervous / Uncertain**
   * Key `3`: **Disengaged**
3. Compute **Cohen's Kappa Coefficient**:
   $$\kappa = \frac{p_o - p_e}{1 - p_e}$$
   where $p_o$ is observed agreement and $p_e$ is hypothetical chance agreement.
4. **Target Benchmark**: $\kappa \ge 0.65$ (indicates substantial inter-rater agreement according to Landis & Koch, 1977).

---

## 4. Subject-Independent Data Splitting (CRITICAL)
**Never perform a random train/test split on video frames!**
If Frame 45 of Volunteer 1 is in Train, and Frame 46 is in Test, the model simply memorizes Volunteer 1's facial structure, hair, and bedroom background, achieving false $\approx 95\%$ accuracy that immediately collapses on new users.

### The Correct Protocol: Group-by-Person Split
* **Train Set**: 4 to 6 volunteers ($\approx 75\%$ of data).
* **Test Set (Held-out)**: 1 to 2 volunteers ($\approx 25\%$ of data).
* **Or Leave-One-Person-Out Cross-Validation (LOOCV)**: Train on $K-1$ participants, evaluate on the $K$-th participant, rotate $K$ times, and report mean $\pm$ standard deviation.
