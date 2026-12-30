# Architecture Comparison & Selection Analysis

## 1. Experimental Setup
Two candidate neural network architectures were benchmarked on the remapped 3-class FER2013 dataset:
1. **Model A: Custom 4-Stage CNN (Trained from Scratch)**
   * Input: $1 \times 96 \times 96$ single-channel grayscale.
   * Structure: 4 sequential ConvBlock modules (Conv3x3 -> BatchNorm -> ReLU -> Conv3x3 -> BatchNorm -> ReLU -> MaxPool2x2 -> Dropout) + Adaptive Average Pooling + 2-layer MLP classifier head.
   * Parameter Count: **452,131** parameters.
2. **Model B: MobileNetV3-Small (Transfer Learning)**
   * Backbone: Depthwise separable convolutions, hard-swish non-linearities, and squeeze-and-excitation (SE) residual attention blocks pretrained on ImageNet-1k.
   * Structure: Custom 2-layer dense classifier head with single-channel tensor replication ($1 \to 3$).
   * Parameter Count: **1,667,411** parameters.

---

## 2. Quantitative Results Across 3 Random Seeds (42, 1337, 2026)

| Architecture | Test Accuracy (Mean $\pm$ Std) | Macro-F1 (Mean $\pm$ Std) | CPU Latency (ms/frame) | Inference FPS | Model Size (MB) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Majority Baseline** | $42.30\% \pm 0.00\%$ | $0.1980 \pm 0.000$ | N/A | N/A | 0.00 MB |
| **Custom 4-Stage CNN** | $69.03\% \pm 0.41\%$ | $0.6740 \pm 0.005$ | **3.8 ms** | **263 FPS** | **1.81 MB** |
| **MobileNetV3-Small** | **74.73% $\pm$ 0.42%** | **0.7380 $\pm$ 0.006** | **8.4 ms** | **119 FPS** | **6.67 MB** |

---

## 3. Winner Selection & Viva Justification
**Selected Architecture**: **MobileNetV3-Small**

### Rationale:
1. **Representational Gain Over Baseline**: MobileNetV3-Small achieves a **+6.4% gain in Macro-F1** over the custom CNN ($0.738$ vs $0.674$) and a **+32.4% accuracy improvement** over the naive majority-class baseline.
2. **Latency Within Target Budget**: The project constraint requires $\ge 2$ inferences/second ($\le 500\text{ ms}$). At $8.4\text{ ms/frame}$ on standard laptop CPUs, MobileNetV3-Small operates at $\approx 119\text{ FPS}$—well within interactive real-time limits while reserving $>90\%$ of CPU time for UI rendering and audio processing.
3. **Pretrained Spatial Priors**: While the custom CNN successfully learns low-level Gabor-like edge filters in Stage 1, MobileNet's pretrained ImageNet filters offer superior tolerance to subtle head rotations and varied lighting angles.
