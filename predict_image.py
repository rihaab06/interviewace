#!/usr/bin/env python3
"""
InterviewAce Single-Image Prediction Tool (predict_image.py)
===========================================================
Runs delivery signal proxy classification on a single static image file using
the custom-trained ONNX model on CPU.

Usage:
  python predict_image.py path/to/image.jpg
  python predict_image.py path/to/image.jpg --model ml/models/weights/final_model.onnx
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

CLASSES = [
    "Engaged / Neutral",
    "Nervous / Uncertain",
    "Disengaged"
]

DISCLAIMER = "Facial reaction signal - heuristic proxy for delivery, not an emotion or psychological assessment."

def softmax(x):
    e = np.exp(x - np.max(x))
    return e / np.sum(e)

def predict_single_image(image_path: str, model_path: str):
    if not Path(image_path).exists():
        print(f"Error: Target image '{image_path}' does not exist.")
        sys.exit(1)

    if not Path(model_path).exists():
        print(f"Error: Model file '{model_path}' not found.")
        print("Please export or train weights first.")
        sys.exit(1)

    # 1. Load image
    img = cv2.imread(image_path)
    if img is None:
        print(f"Error: OpenCV could not decode '{image_path}'. Ensure it is a valid JPG/PNG.")
        sys.exit(1)

    # 2. Detect face
    cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
    detector = cv2.CascadeClassifier(cascade_path)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    faces = detector.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(40, 40))

    if len(faces) == 0:
        print("Notice: No frontal face detected by Haar Cascade. Using central crop fallback.")
        h, w = img.shape[:2]
        min_dim = min(h, w)
        cy, cx = h // 2, w // 2
        half = min_dim // 2
        crop = img[cy - half : cy + half, cx - half : cx + half]
    else:
        faces = sorted(faces, key=lambda b: b[2] * b[3], reverse=True)
        fx, fy, fw, fh = faces[0]
        mx, my = int(fw * 0.15), int(fh * 0.15)
        h, w = img.shape[:2]
        crop = img[max(0, fy - my):min(h, fy + fh + my), max(0, fx - mx):min(w, fx + fw + mx)]

    # 3. Standardize to 96x96 grayscale
    if len(crop.shape) == 3:
        crop_gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    else:
        crop_gray = crop

    resized = cv2.resize(crop_gray, (96, 96), interpolation=cv2.INTER_AREA)
    norm = resized.astype(np.float32) / 255.0
    tensor = np.expand_dims(np.expand_dims(norm, axis=0), axis=0) # (1, 1, 96, 96)

    # 4. ONNX Runtime Inference
    session = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
    input_name = session.get_inputs()[0].name

    t0 = time.perf_counter()
    logits = session.run(None, {input_name: tensor})[0][0]
    latency_ms = (time.perf_counter() - t0) * 1000.0

    probs = softmax(logits)
    pred_idx = int(np.argmax(probs))

    # 5. Output Clean Scannable Results
    print("\n" + "=" * 55)
    print("  InterviewAce Single-Image Prediction Report")
    print("=" * 55)
    print(f"  Target Image:     {image_path}")
    print(f"  Model File:       {model_path}")
    print(f"  CPU Latency:      {latency_ms:.2f} ms")
    print("-" * 55)
    print(f"  TOP PREDICTION:   {CLASSES[pred_idx]}")
    print(f"  CONFIDENCE:       {probs[pred_idx] * 100.0:.2f}%")
    print("-" * 55)
    print("  Class Probability Distribution:")
    for idx, (cname, prob) in enumerate(zip(CLASSES, probs)):
        bar = "#" * int(prob * 30)
        marker = " <--" if idx == pred_idx else ""
        print(f"    [{idx}] {cname:<22}: {prob * 100.0:5.2f}% | {bar:<30}{marker}")
    print("=" * 55)
    print(f"  Disclaimer: {DISCLAIMER}")
    print("=" * 55 + "\n")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Classify delivery signal proxy for a single image file")
    parser.add_argument("image", type=str, help="Path to input image file (JPG, PNG)")
    parser.add_argument("--model", type=str, default="ml/models/weights/final_model.onnx", help="Path to ONNX weights")
    args = parser.parse_args()

    predict_single_image(args.image, args.model)
