#!/usr/bin/env python3
"""
InterviewAce Offline Teacher Demonstration (demo_local.py)
==========================================================
Runs live real-time facial delivery signal proxy classification using the exported
final_model.onnx weight file with onnxruntime on CPU.

Requirements:
  - ZERO INTERNET ACCESS REQUIRED (Teacher viva demonstration with Wi-Fi disabled).
  - Web camera (device index 0 or specified via --camera).
  - Target model: ml/models/weights/final_model.onnx

Usage:
  python demo_local.py
  python demo_local.py --model ml/models/weights/final_model.onnx --camera 0
"""

import sys
import time
import argparse
from pathlib import Path
import cv2
import numpy as np

try:
    import onnxruntime as ort
except ImportError:
    print("Error: onnxruntime is not installed. Run 'pip install -r requirements.txt'")
    sys.exit(1)

# Class taxonomy & color coding
CLASSES = {
    0: ("Engaged / Neutral", (0, 200, 100)),     # Green
    1: ("Nervous / Uncertain", (0, 165, 255)),   # Orange/Amber
    2: ("Disengaged", (220, 100, 50)),           # Slate/Blue
}

DISCLAIMER_TEXT = "Facial reaction signal - heuristic proxy for delivery, not an emotion or psychological assessment."

def load_face_detector():
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    if not Path(cascade_path).exists():
        raise FileNotFoundError(f"Haar Cascade detector not found at {cascade_path}")
    return cv2.CascadeClassifier(cascade_path)

def preprocess_face_crop(face_crop, target_size=(96, 96)):
    """Preprocesses face crop: grayscale -> resize 96x96 -> normalize [0, 1] -> shape (1, 1, 96, 96)."""
    if len(face_crop.shape) == 3 and face_crop.shape[2] == 3:
        gray = cv2.cvtColor(face_crop, cv2.COLOR_BGR2GRAY)
    else:
        gray = face_crop

    resized = cv2.resize(gray, target_size, interpolation=cv2.INTER_AREA)
    norm = resized.astype(np.float32) / 255.0
    tensor = np.expand_dims(np.expand_dims(norm, axis=0), axis=0) # (1, 1, 96, 96)
    return tensor

def softmax(logits):
    exp_logits = np.exp(logits - np.max(logits, axis=1, keepdims=True))
    return exp_logits / np.sum(exp_logits, axis=1, keepdims=True)

def run_local_demo(model_path: str, camera_idx: int = 0):
    print("\n" + "=" * 65)
    print("  InterviewAce - Local Real-Time CPU Delivery Signal Demo")
    print("=" * 65)
    print(f"  Model ONNX Path: {model_path}")
    print(f"  Execution Device: CPU (onnxruntime CPUExecutionProvider)")
    print(f"  Internet Connectivity: Not Required (Fully Offline)")
    print("=" * 65 + "\n")

    if not Path(model_path).exists():
        print(f"Error: Model weights not found at '{model_path}'.")
        print("Please train or export weights first via 'python ml/models/export_onnx.py'.")
        sys.exit(1)

    # Initialize ONNX Runtime CPU session
    session_options = ort.SessionOptions()
    session_options.intra_op_num_threads = 2
    session = ort.InferenceSession(model_path, sess_options=session_options, providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name

    face_detector = load_face_detector()
    cap = cv2.VideoCapture(camera_idx)
    if not cap.isOpened():
        print(f"Error: Unable to access camera device {camera_idx}.")
        sys.exit(1)

    # Frame timing
    prev_time = time.perf_counter()
    fps_history = []
    latency_history = []

    cv2.namedWindow("InterviewAce - Offline Demo", cv2.WINDOW_NORMAL)
    cv2.resizeWindow("InterviewAce - Offline Demo", 960, 680)

    print("Camera feed active. Press 'q' or ESC in the window to exit.")

    while True:
        ret, frame = cap.read()
        if not ret:
            print("Warning: Failed to grab camera frame.")
            break

        # Flip horizontally for natural mirror feel
        frame = cv2.flip(frame, 1)
        h, w = frame.shape[:2]

        current_time = time.perf_counter()
        delta = current_time - prev_time
        prev_time = current_time
        fps = 1.0 / delta if delta > 0 else 30.0
        fps_history.append(fps)
        if len(fps_history) > 30:
            fps_history.pop(0)
        smoothed_fps = np.mean(fps_history)

        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = face_detector.detectMultiScale(
            gray, scaleFactor=1.1, minNeighbors=5, minSize=(70, 70)
        )

        detected_class_name = "Searching for face..."
        confidence = 0.0
        latency_ms = 0.0
        color = (180, 180, 180)

        if len(faces) > 0:
            # Pick largest face
            faces = sorted(faces, key=lambda b: b[2] * b[3], reverse=True)
            fx, fy, fw, fh = faces[0]

            # 15% margin
            mx = int(fw * 0.15)
            my = int(fh * 0.15)
            x1, y1 = max(0, fx - mx), max(0, fy - my)
            x2, y2 = min(w, fx + fw + mx), min(h, fy + fh + my)
            face_crop = frame[y1:y2, x1:x2]

            if face_crop.size > 0:
                input_tensor = preprocess_face_crop(face_crop)

                t_inf_start = time.perf_counter()
                logits = session.run(None, {input_name: input_tensor})[0]
                latency_ms = (time.perf_counter() - t_inf_start) * 1000.0
                latency_history.append(latency_ms)
                if len(latency_history) > 30:
                    latency_history.pop(0)

                probs = softmax(logits)[0]
                pred_idx = int(np.argmax(probs))
                confidence = probs[pred_idx] * 100.0
                detected_class_name, color = CLASSES[pred_idx]

                # Draw face bounding box & target corner brackets
                cv2.rectangle(frame, (fx, fy), (fx + fw, fy + fh), color, 2)
                corner_len = int(fw * 0.15)
                # Top-left bracket
                cv2.line(frame, (fx, fy), (fx + corner_len, fy), color, 4)
                cv2.line(frame, (fx, fy), (fx, fy + corner_len), color, 4)
                # Bottom-right bracket
                cv2.line(frame, (fx + fw, fy + fh), (fx + fw - corner_len, fy + fh), color, 4)
                cv2.line(frame, (fx + fw, fy + fh), (fx + fw, fy + fh - corner_len), color, 4)

                # Floating pill-label above face
                label_str = f"{detected_class_name} ({confidence:.1f}%)"
                cv2.putText(frame, label_str, (fx, max(25, fy - 12)),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.65, color, 2)

        # Top diagnostic bar
        overlay = frame.copy()
        cv2.rectangle(overlay, (0, 0), (w, 55), (15, 23, 42), -1)
        cv2.addWeighted(overlay, 0.85, frame, 0.15, 0, frame)

        cv2.putText(frame, "INTERVIEWACE | LOCAL INFERENCE", (16, 26),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 2)

        avg_lat = np.mean(latency_history) if latency_history else 0.0
        telemetry = f"FPS: {smoothed_fps:.1f} | Latency: {avg_lat:.1f} ms/frame | Model: ONNX CPU"
        cv2.putText(frame, telemetry, (16, 46),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.45, (160, 220, 255), 1)

        # Bottom scientific disclaimer bar
        cv2.rectangle(overlay, (0, h - 35), (w, h), (10, 15, 25), -1)
        cv2.addWeighted(overlay, 0.90, frame, 0.10, 0, frame)
        cv2.putText(frame, DISCLAIMER_TEXT, (14, h - 12),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.40, (200, 200, 200), 1)

        cv2.imshow("InterviewAce - Offline Demo", frame)

        key = cv2.waitKey(1) & 0xFF
        if key == ord('q') or key == 27: # 'q' or ESC
            break

    cap.release()
    cv2.destroyAllWindows()
    print("\nLocal demonstration closed cleanly.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="InterviewAce Offline CPU Live Webcam Demo")
    parser.add_argument("--model", type=str, default="ml/models/weights/final_model.onnx", help="Path to ONNX weights")
    parser.add_argument("--camera", type=int, default=0, help="Camera device index (default 0)")
    args = parser.parse_args()

    run_local_demo(args.model, args.camera)
