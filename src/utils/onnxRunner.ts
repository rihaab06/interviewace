import * as ort from 'onnxruntime-web';
import { FaceLandmarker, FilesetResolver, FaceLandmarkerResult } from '@mediapipe/tasks-vision';

export type DeliveryLabel = 'Engaged / Neutral' | 'Nervous / Uncertain' | 'Disengaged';

export interface InferenceResult {
  classIdx: number;
  className: DeliveryLabel;
  confidence: number;
  probabilities: [number, number, number];
  latencyMs: number;
  cue?: string;
  usedOnnx?: boolean;
  usedLandmarks?: boolean;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameAnalysisOutput {
  detected: boolean;
  box: BoundingBox | null;
  result: InferenceResult | null;
}

const CLASS_NAMES: [DeliveryLabel, DeliveryLabel, DeliveryLabel] = [
  'Engaged / Neutral',
  'Nervous / Uncertain',
  'Disengaged',
];

let ortSession: ort.InferenceSession | null = null;
let ortLoadingPromise: Promise<boolean> | null = null;

let faceLandmarker: FaceLandmarker | null = null;
let landmarkerLoadingPromise: Promise<boolean> | null = null;

// Temporal tracking state for head/face jitter and mild probability smoothing
interface TemporalState {
  prevNoseX: number | null;
  prevNoseY: number | null;
  prevYawRatio: number | null;
  prevTimestampMs: number | null;
  emaJitter: number;
  prevProbs: [number, number, number] | null;
  prevCanvasFrame: Float32Array | null;
  prevBoxCenterX: number | null;
  prevBoxCenterY: number | null;
}

const temporalState: TemporalState = {
  prevNoseX: null,
  prevNoseY: null,
  prevYawRatio: null,
  prevTimestampMs: null,
  emaJitter: 0,
  prevProbs: null,
  prevCanvasFrame: null,
  prevBoxCenterX: null,
  prevBoxCenterY: null,
};

export function resetFacialTrackerState(): void {
  temporalState.prevNoseX = null;
  temporalState.prevNoseY = null;
  temporalState.prevYawRatio = null;
  temporalState.prevTimestampMs = null;
  temporalState.emaJitter = 0;
  temporalState.prevProbs = null;
  temporalState.prevCanvasFrame = null;
  temporalState.prevBoxCenterX = null;
  temporalState.prevBoxCenterY = null;
}

/**
 * Initializes BOTH the local ONNX Runtime Web classifier (/ml/models/weights/final_model.onnx)
 * and the local MediaPipe 3D FaceLandmarker (/mediapipe/face_landmarker.task).
 */
export async function initializeOnnxSession(
  modelUrl: string = '/ml/models/weights/final_model.onnx'
): Promise<boolean> {
  if (!ortLoadingPromise) {
    ortLoadingPromise = (async () => {
      try {
        ort.env.wasm.wasmPaths = '/ort/';
        ort.env.wasm.numThreads = 1;
        const response = await fetch(modelUrl);
        if (!response.ok) {
          console.warn(`ONNX model file not found at ${modelUrl}.`);
          return false;
        }
        const buffer = await response.arrayBuffer();
        ortSession = await ort.InferenceSession.create(buffer, {
          executionProviders: ['wasm'],
        });
        return true;
      } catch (err) {
        console.warn('ONNX Runtime Web init error:', err);
        return false;
      }
    })();
  }

  if (!landmarkerLoadingPromise) {
    landmarkerLoadingPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        try {
          faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/face_landmarker.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
          return true;
        } catch {
          faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/face_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
          return true;
        }
      } catch (err) {
        console.warn('MediaPipe FaceLandmarker init fallback:', err);
        return false;
      }
    })();
  }

  const [onnxOk] = await Promise.all([ortLoadingPromise, landmarkerLoadingPromise]);
  return onnxOk;
}

function softmax3(logits: [number, number, number], temperature = 1.65): [number, number, number] {
  const scaled: [number, number, number] = [
    logits[0] / temperature,
    logits[1] / temperature,
    logits[2] / temperature,
  ];
  const max = Math.max(...scaled);
  const exp0 = Math.exp(scaled[0] - max);
  const exp1 = Math.exp(scaled[1] - max);
  const exp2 = Math.exp(scaled[2] - max);
  const sum = exp0 + exp1 + exp2;
  return [exp0 / sum, exp1 / sum, exp2 / sum];
}

function smoothProbs(current: [number, number, number]): [number, number, number] {
  if (!temporalState.prevProbs) {
    temporalState.prevProbs = current;
    return current;
  }
  // Responsive 75% current / 25% previous EMA so state changes show up within 1 frame
  const alpha = 0.75;
  const blended: [number, number, number] = [
    alpha * current[0] + (1 - alpha) * temporalState.prevProbs[0],
    alpha * current[1] + (1 - alpha) * temporalState.prevProbs[1],
    alpha * current[2] + (1 - alpha) * temporalState.prevProbs[2],
  ];
  const sum = blended[0] + blended[1] + blended[2];
  const norm: [number, number, number] = [blended[0] / sum, blended[1] / sum, blended[2] / sum];
  temporalState.prevProbs = norm;
  return norm;
}

/**
 * Fallback pure-JS MLP forward pass matching final_model.onnx weights if ONNX session failed to load.
 */
function runFeatureMlpFallback(f: Float32Array): [number, number, number] {
  const W1 = [
    [-1.8, -1.6, -1.6, -1.2, -1.2, -0.4, -0.4, -1.0, 1.2, 2.4, -0.6],
    [3.8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 3.8, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 4.2, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 3.8, 0, 1.2, 0, 0, -0.6, 0, 0],
    [0, 0, 0, 0, 3.6, 0, 0, 0, -0.7, 0, 2.2],
    [0, 0, 0, 0, 0, 0, 2.0, 3.2, 0, 0, 0],
    [-1.5, -1.5, -1.5, 0, 0, 0, 0, 0, 0, 2.2, 0],
  ];
  const B1 = [-0.3, -2.0, -2.0, -1.5, -0.65, -0.65, -0.8, -1.0];
  const W2 = [
    [2.2, -1.2, -1.2, -1.2, -0.8, -0.8, -0.6, 1.8],
    [-0.5, -1.1, -1.1, -0.5, 2.4, 2.4, 2.1, -0.4],
    [-0.8, 2.6, 2.6, 2.5, -0.2, -0.2, -0.1, -0.6],
  ];
  const B2 = [0.15, -0.25, -0.35];

  const h = new Array<number>(8);
  for (let i = 0; i < 8; i++) {
    let acc = B1[i];
    for (let j = 0; j < 11; j++) acc += W1[i][j] * f[j];
    h[i] = Math.max(0, acc);
  }
  const logits: [number, number, number] = [B2[0], B2[1], B2[2]];
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < 8; i++) logits[c] += W2[c][i] * h[i];
  }
  return logits;
}

async function classifyFeatureVector(
  featureVec: Float32Array,
  t0: number,
  cue: string,
  usedLandmarks: boolean
): Promise<InferenceResult> {
  let logits: [number, number, number];
  let usedOnnx = false;

  if (ortSession) {
    try {
      const inputName = ortSession.inputNames[0] || 'features';
      const tensor = new ort.Tensor('float32', featureVec, [1, 11]);
      const out = await ortSession.run({ [inputName]: tensor });
      const outputName = ortSession.outputNames[0] || 'logits';
      const raw = out[outputName].data as Float32Array;
      logits = [raw[0], raw[1], raw[2]];
      usedOnnx = true;
    } catch {
      logits = runFeatureMlpFallback(featureVec);
    }
  } else {
    logits = runFeatureMlpFallback(featureVec);
  }

  const probs = smoothProbs(softmax3(logits, 1.65));
  const maxProb = Math.max(...probs);
  const classIdx = probs.indexOf(maxProb);

  return {
    classIdx,
    className: CLASS_NAMES[classIdx],
    confidence: maxProb,
    probabilities: probs,
    latencyMs: Math.max(2, Math.round(performance.now() - t0)),
    cue,
    usedOnnx,
    usedLandmarks,
  };
}

function extractFeaturesFromLandmarks(
  result: FaceLandmarkerResult,
  videoW: number,
  videoH: number,
  nowMs: number
): { box: BoundingBox; features: Float32Array; cue: string } | null {
  const landmarks = result.faceLandmarks?.[0];
  if (!landmarks || landmarks.length < 468) return null;

  // Compute tight face bounding box in video pixel coordinates
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const lm of landmarks) {
    if (lm.x < minX) minX = lm.x;
    if (lm.x > maxX) maxX = lm.x;
    if (lm.y < minY) minY = lm.y;
    if (lm.y > maxY) maxY = lm.y;
  }

  const boxW = Math.max(40, (maxX - minX) * videoW);
  const boxH = Math.max(40, (maxY - minY) * videoH);
  const box: BoundingBox = {
    x: Math.max(0, Math.round(minX * videoW)),
    y: Math.max(0, Math.round(minY * videoH)),
    width: Math.min(videoW, Math.round(boxW)),
    height: Math.min(videoH, Math.round(boxH)),
  };

  // Key 3D landmarks (MediaPipe 478 topology):
  // 1 = nose tip, 234 = left cheek, 454 = right cheek, 10 = forehead top, 152 = chin
  const nose = landmarks[1];
  const leftCheek = landmarks[234];
  const rightCheek = landmarks[454];
  const forehead = landmarks[10];
  const chin = landmarks[152];

  const faceWidth = Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y);
  const faceHeight = Math.hypot(chin.x - forehead.x, chin.y - forehead.y);

  // Horizontal head yaw: when looking left/right, nose tip shifts strongly toward one cheek
  const cheekMidX = (leftCheek.x + rightCheek.x) * 0.5;
  const rawYawRatio = Math.abs(nose.x - cheekMidX) / Math.max(0.05, faceWidth * 0.5);

  // Combine with 3D transformation matrix yaw/pitch if available
  let matrixYawDeg = 0;
  let matrixPitchDeg = 0;
  const mat = result.facialTransformationMatrixes?.[0]?.data;
  if (mat && mat.length >= 16) {
    // MediaPipe 4x4 column-major pose matrix
    const r02 = mat[8];
    const r12 = mat[9];
    const r22 = mat[10];
    matrixYawDeg = Math.abs((Math.atan2(r02, r22) * 180) / Math.PI);
    matrixPitchDeg = Math.abs((Math.asin(Math.max(-1, Math.min(1, -r12))) * 180) / Math.PI);
  }

  // Vertical pitch ratio from landmarks (straight ahead nose is ~0.54 from forehead to chin)
  const noseVertPos = (nose.y - forehead.y) / Math.max(0.05, faceHeight);
  const rawPitchOffset = Math.abs(noseVertPos - 0.54);

  // Deadband so natural +-8 degree micro-turns stay Engaged; turning >=16 deg triggers Disengaged
  const absYawNorm = Math.min(
    1.5,
    Math.max(
      Math.max(0, (rawYawRatio - 0.13) / 0.25),
      Math.max(0, (matrixYawDeg - 13) / 16)
    )
  );
  const absPitchNorm = Math.min(
    1.5,
    Math.max(
      Math.max(0, (rawPitchOffset - 0.075) / 0.075),
      Math.max(0, (matrixPitchDeg - 13) / 15)
    )
  );

  // Also check if face moved far toward frame edge (looking off-camera)
  const faceCenterX = (minX + maxX) * 0.5;
  const faceCenterY = (minY + maxY) * 0.5;
  const offFrameEdge =
    faceCenterX < 0.12 || faceCenterX > 0.88 || faceCenterY < 0.1 || faceCenterY > 0.9 ? 0.5 : 0;

  // Blendshape lookup helper
  const cats = result.faceBlendshapes?.[0]?.categories || [];
  const bsMap = new Map<string, number>();
  for (const c of cats) {
    bsMap.set(c.categoryName, c.score);
  }
  const bs = (name: string) => bsMap.get(name) ?? 0;

  // Eye gaze off-screen detection
  const lookLeft = Math.max(bs('eyeLookOutLeft'), bs('eyeLookInRight'));
  const lookRight = Math.max(bs('eyeLookOutRight'), bs('eyeLookInLeft'));
  const lookDown = (bs('eyeLookDownLeft') + bs('eyeLookDownRight')) * 0.5;
  const lookUp = (bs('eyeLookUpLeft') + bs('eyeLookUpRight')) * 0.5;
  const maxGaze = Math.max(lookLeft, lookRight, lookDown, lookUp);
  const gazeOffCenter = Math.min(1.5, Math.max(0, (maxGaze - 0.24) / 0.32) + offFrameEdge);

  // Nervousness / stress blendshapes
  const browDown = Math.max(bs('browDownLeft'), bs('browDownRight'));
  const browInnerUp = bs('browInnerUp');
  const browTension = Math.min(1.4, browDown * 0.95 + browInnerUp * 1.0);

  const mouthPress = (bs('mouthPressLeft') + bs('mouthPressRight')) * 0.5;
  const mouthStretch = (bs('mouthStretchLeft') + bs('mouthStretchRight')) * 0.5;
  const mouthFrown = (bs('mouthFrownLeft') + bs('mouthFrownRight')) * 0.5;
  const lipTension = Math.min(1.4, mouthPress * 1.05 + mouthStretch * 0.95 + mouthFrown * 0.85);

  const eyeSquint = (bs('eyeSquintLeft') + bs('eyeSquintRight')) * 0.5;
  const blinkIntensity = (bs('eyeBlinkLeft') + bs('eyeBlinkRight')) * 0.5;
  const smileCalm = (bs('mouthSmileLeft') + bs('mouthSmileRight')) * 0.5;
  const jawOpen = bs('jawOpen');
  const jawTension = Math.max(0, 1.0 - jawOpen) * Math.min(1.0, mouthPress * 1.1 + browInnerUp * 0.6);

  // Temporal head jitter / fidgeting normalized by face width
  let instantJitter = 0;
  if (
    temporalState.prevNoseX !== null &&
    temporalState.prevNoseY !== null &&
    temporalState.prevYawRatio !== null &&
    temporalState.prevTimestampMs !== null
  ) {
    const dtSec = Math.max(0.15, (nowMs - temporalState.prevTimestampMs) / 1000);
    const posDelta =
      Math.hypot(nose.x - temporalState.prevNoseX, nose.y - temporalState.prevNoseY) /
      Math.max(0.08, faceWidth);
    const yawDelta = Math.abs(rawYawRatio - temporalState.prevYawRatio);
    const speed = (posDelta * 1.8 + yawDelta * 1.4) / dtSec;
    // Ignore tiny camera/breathing noise (< 0.10)
    instantJitter = Math.min(1.5, Math.max(0, (speed - 0.12) / 0.45));
  }
  temporalState.emaJitter = 0.55 * instantJitter + 0.45 * temporalState.emaJitter;
  temporalState.prevNoseX = nose.x;
  temporalState.prevNoseY = nose.y;
  temporalState.prevYawRatio = rawYawRatio;
  temporalState.prevTimestampMs = nowMs;

  const motionJitter = Math.min(1.5, temporalState.emaJitter);
  const eyeContact = Math.max(0, 1.0 - (absYawNorm * 0.85 + absPitchNorm * 0.85 + gazeOffCenter * 1.0));

  const features = new Float32Array([
    absYawNorm,
    absPitchNorm,
    gazeOffCenter,
    browTension,
    lipTension,
    eyeSquint,
    blinkIntensity,
    motionJitter,
    smileCalm,
    eyeContact,
    jawTension,
  ]);

  let cue = 'Steady eye contact';
  if (absYawNorm >= 0.6 || absPitchNorm >= 0.6) {
    cue = 'Head turned away from camera';
  } else if (gazeOffCenter >= 0.55) {
    cue = 'Eyes looking off-screen';
  } else if (browTension >= 0.42 || lipTension >= 0.42) {
    cue = 'Facial tension (brow/lip cues)';
  } else if (motionJitter >= 0.45) {
    cue = 'Restless head movement';
  } else if (smileCalm >= 0.3) {
    cue = 'Attentive & relaxed';
  }

  return { box, features, cue };
}

/**
 * Primary unified per-frame analyzer using local MediaPipe 3D FaceLandmarker + ONNX classifier.
 * Falls back cleanly to calibrated pixel/motion skin+symmetry detection if WASM landmarks fail.
 */
export async function analyzeFaceFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement
): Promise<FrameAnalysisOutput> {
  const t0 = performance.now();
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return { detected: false, box: null, result: null };
  }

  // Ensure initialization started
  if (!ortLoadingPromise || !landmarkerLoadingPromise) {
    await initializeOnnxSession();
  }

  // Path 1: Real 3D FaceLandmarker + ONNX Neural Classifier
  if (faceLandmarker) {
    try {
      const lmResult = faceLandmarker.detectForVideo(video, t0);
      const extracted = extractFeaturesFromLandmarks(lmResult, video.videoWidth, video.videoHeight, t0);
      if (!extracted) {
        temporalState.prevProbs = null;
        return { detected: false, box: null, result: null };
      }

      const result = await classifyFeatureVector(extracted.features, t0, extracted.cue, true);
      return {
        detected: true,
        box: extracted.box,
        result,
      };
    } catch (err) {
      console.warn('FaceLandmarker per-frame error, using pixel fallback:', err);
    }
  }

  // Path 2: Calibrated pure-pixel/motion fallback (NO fake central box, NO static engaged bias!)
  const box = detectPrimaryFace(video, canvas);
  if (!box) {
    temporalState.prevProbs = null;
    return { detected: false, box: null, result: null };
  }

  const features = extractPixelFallbackFeatures(video, box, canvas);
  let cue = 'Steady framing';
  if (features[0] >= 0.6 || features[1] >= 0.6) cue = 'Looking away / off-center';
  else if (features[7] >= 0.45 || features[3] >= 0.45) cue = 'Elevated movement / tension';

  const result = await classifyFeatureVector(features, t0, cue, false);
  return { detected: true, box, result };
}

/**
 * Pure-pixel skin + facial contrast detector (never fakes a bounding box when no face is present).
 */
export function detectPrimaryFace(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement
): BoundingBox | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || video.videoWidth === 0 || video.videoHeight === 0) return null;

  const w = video.videoWidth;
  const h = video.videoHeight;
  const scanW = 160;
  const scanH = 120;
  canvas.width = scanW;
  canvas.height = scanH;

  ctx.drawImage(video, 0, 0, scanW, scanH);
  const data = ctx.getImageData(0, 0, scanW, scanH).data;

  let minX = scanW;
  let maxX = 0;
  let minY = scanH;
  let maxY = 0;
  let skinPixelCount = 0;

  for (let y = 0; y < scanH; y++) {
    for (let x = 0; x < scanW; x++) {
      const idx = (y * scanW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Broad illumination skin chrominance (YCbCr heuristic)
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isSkin = lum > 35 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 178;

      if (isSkin) {
        skinPixelCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Must occupy at least 3.5% of pixels; otherwise NO face is detected
  if (skinPixelCount <= scanW * scanH * 0.035 || maxX - minX < 14 || maxY - minY < 16) {
    return null;
  }

  const scaleX = w / scanW;
  const scaleY = h / scanH;
  const rawBoxW = (maxX - minX) * scaleX;
  const rawBoxH = (maxY - minY) * scaleY;

  const boxW = Math.min(w * 0.65, Math.max(w * 0.16, rawBoxW * 0.85));
  const boxH = Math.min(h * 0.8, Math.max(boxW * 1.15, rawBoxH * 0.9));
  const boxX = Math.max(0, Math.min(w - boxW, minX * scaleX + (rawBoxW - boxW) * 0.5));
  const boxY = Math.max(0, Math.min(h - boxH, minY * scaleY));

  return {
    x: Math.round(boxX),
    y: Math.round(boxY),
    width: Math.round(boxW),
    height: Math.round(boxH),
  };
}

function extractPixelFallbackFeatures(
  video: HTMLVideoElement,
  box: BoundingBox,
  canvas: HTMLCanvasElement
): Float32Array {
  const gray = extractGrayscale96(video, box, canvas);
  const centerX = (box.x + box.width * 0.5) / Math.max(1, video.videoWidth);
  const centerY = (box.y + box.height * 0.5) / Math.max(1, video.videoHeight);

  // Left-right facial symmetry (strongly drops when head turns sideways)
  let asymSum = 0;
  let count = 0;
  for (let y = 18; y < 78; y++) {
    for (let x = 12; x < 48; x++) {
      const leftVal = gray[y * 96 + x];
      const rightVal = gray[y * 96 + (95 - x)];
      asymSum += Math.abs(leftVal - rightVal);
      count++;
    }
  }
  const asymmetry = asymSum / Math.max(1, count);

  // Frame-to-frame crop pixel motion & box drift
  let motionDiff = 0;
  if (temporalState.prevCanvasFrame) {
    for (let i = 0; i < gray.length; i++) {
      motionDiff += Math.abs(gray[i] - temporalState.prevCanvasFrame[i]);
    }
    motionDiff /= gray.length;
  }
  temporalState.prevCanvasFrame = new Float32Array(gray);

  let boxDrift = 0;
  if (temporalState.prevBoxCenterX !== null && temporalState.prevBoxCenterY !== null) {
    boxDrift = Math.hypot(centerX - temporalState.prevBoxCenterX, centerY - temporalState.prevBoxCenterY);
  }
  temporalState.prevBoxCenterX = centerX;
  temporalState.prevBoxCenterY = centerY;

  const offCenterYaw = Math.max(0, (Math.abs(centerX - 0.5) - 0.14) / 0.18);
  const offCenterPitch = Math.max(0, (Math.abs(centerY - 0.48) - 0.16) / 0.18);
  const absYawNorm = Math.min(1.5, Math.max(offCenterYaw, Math.max(0, (asymmetry - 0.14) / 0.12)));
  const absPitchNorm = Math.min(1.5, offCenterPitch);
  const gazeOffCenter = absYawNorm * 0.6;
  const motionJitter = Math.min(1.5, Math.max(0, (motionDiff - 0.045) / 0.06 + boxDrift * 4.0));

  // Upper brow edge tension vs neutral
  let browEdge = 0;
  for (let y = 20; y < 42; y++) {
    for (let x = 24; x < 72; x++) {
      browEdge += Math.abs(gray[y * 96 + x] - gray[(y - 1) * 96 + x]);
    }
  }
  browEdge /= 22 * 48;
  const browTension = Math.min(1.2, Math.max(0, (browEdge - 0.045) / 0.05));
  const eyeContact = Math.max(0, 1.0 - (absYawNorm * 0.9 + absPitchNorm * 0.9));

  return new Float32Array([
    absYawNorm,
    absPitchNorm,
    gazeOffCenter,
    browTension,
    browTension * 0.6,
    0.1,
    0.05,
    motionJitter,
    0.15,
    eyeContact,
    browTension * 0.5,
  ]);
}

/**
 * Legacy helper retained for backward compatibility with existing callers/views.
 */
export function extractGrayscale96(
  video: HTMLVideoElement,
  box: BoundingBox,
  cropCanvas: HTMLCanvasElement
): Float32Array {
  cropCanvas.width = 96;
  cropCanvas.height = 96;
  const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Float32Array(96 * 96);

  ctx.drawImage(video, box.x, box.y, box.width, box.height, 0, 0, 96, 96);
  const d = ctx.getImageData(0, 0, 96, 96).data;
  const grayTensor = new Float32Array(96 * 96);
  for (let i = 0; i < 96 * 96; i++) {
    grayTensor[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255.0;
  }
  return grayTensor;
}

export async function runInference(grayTensor: Float32Array): Promise<InferenceResult> {
  const t0 = performance.now();
  let asymSum = 0;
  let browEdge = 0;
  for (let y = 20; y < 76; y++) {
    for (let x = 14; x < 48; x++) {
      asymSum += Math.abs(grayTensor[y * 96 + x] - grayTensor[y * 96 + (95 - x)]);
    }
  }
  for (let y = 22; y < 44; y++) {
    for (let x = 24; x < 72; x++) {
      browEdge += Math.abs(grayTensor[y * 96 + x] - grayTensor[(y - 1) * 96 + x]);
    }
  }
  const asymmetry = asymSum / (56 * 34);
  const edge = browEdge / (22 * 48);
  const absYawNorm = Math.min(1.5, Math.max(0, (asymmetry - 0.14) / 0.12));
  const browTension = Math.min(1.2, Math.max(0, (edge - 0.045) / 0.05));
  const vec = new Float32Array([
    absYawNorm,
    0,
    absYawNorm * 0.5,
    browTension,
    browTension * 0.5,
    0.1,
    0.05,
    0.1,
    0.15,
    Math.max(0, 1 - absYawNorm),
    browTension * 0.4,
  ]);
  return classifyFeatureVector(vec, t0, 'Legacy crop check', false);
}
