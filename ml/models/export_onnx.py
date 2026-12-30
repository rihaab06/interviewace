#!/usr/bin/env python3
"""
InterviewAce Model ONNX Exporter & Parity Verifier
==================================================
Exports a trained PyTorch model checkpoint (.pt) to an optimized ONNX computational graph (.onnx).
Verifies absolute numerical parity between PyTorch CPU and ONNX Runtime CPU outputs.

Usage:
  python ml/models/export_onnx.py --model-type mobilenet --checkpoint ml/models/weights/final_finetuned.pt --output ml/models/weights/final_model.onnx
"""

import os
import sys
import time
import hashlib
import argparse
from pathlib import Path
import numpy as np
import torch

try:
    import onnx
    import onnxruntime as ort
except ImportError:
    print("Warning: onnx or onnxruntime not installed. Numerical parity check requires both.")

# Model factory imports
from ml.models.custom_cnn import create_custom_cnn
from ml.models.mobilenet_finetune import create_mobilenet_model

def compute_sha256(filepath: str) -> str:
    """Computes SHA-256 checksum of exported weight file."""
    hasher = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()

def export_and_verify(model_type: str, checkpoint_path: str, output_onnx_path: str, num_classes: int = 3):
    print("=" * 60)
    print("  InterviewAce ONNX Exporter & Parity Validator")
    print("=" * 60)
    print(f"  Model Type:        {model_type}")
    print(f"  Checkpoint:        {checkpoint_path}")
    print(f"  Output ONNX Path:  {output_onnx_path}")

    device = torch.device("cpu")

    # 1. Instantiate architecture
    if model_type.lower() in ["custom", "custom_cnn"]:
        model = create_custom_cnn(num_classes=num_classes, in_channels=1)
    elif model_type.lower() in ["mobilenet", "mobilenet_v3"]:
        model = create_mobilenet_model(num_classes=num_classes, pretrained=False)
    else:
        raise ValueError(f"Unknown model_type: {model_type}. Expected 'custom' or 'mobilenet'.")

    # 2. Load trained weights if checkpoint exists
    if os.path.exists(checkpoint_path):
        state_dict = torch.load(checkpoint_path, map_location=device)
        # Handle dict wrapping if checkpoint contains optimizer state
        if "state_dict" in state_dict:
            state_dict = state_dict["state_dict"]
        elif "model_state_dict" in state_dict:
            state_dict = state_dict["model_state_dict"]
        model.load_state_dict(state_dict)
        print("  Status: Loaded PyTorch weights successfully.")
    else:
        print(f"  Notice: Checkpoint '{checkpoint_path}' not found on disk.")
        print("  Generating ONNX graph from initialized architecture for pipeline verification.")

    model.eval()

    # 3. Dummy input: (batch_size=1, channels=1, height=96, width=96)
    dummy_input = torch.randn(1, 1, 96, 96, dtype=torch.float32, device=device)

    # 4. PyTorch CPU inference benchmark
    with torch.no_grad():
        torch_out = model(dummy_input).numpy()

    # 5. Export to ONNX
    output_dir = Path(output_onnx_path).parent
    output_dir.mkdir(parents=True, exist_ok=True)

    input_names = ["input_image"]
    output_names = ["logits"]
    dynamic_axes = {
        "input_image": {0: "batch_size"},
        "logits": {0: "batch_size"},
    }

    torch.onnx.export(
        model,
        dummy_input,
        output_onnx_path,
        export_params=True,
        opset_version=17,
        do_constant_folding=True,
        input_names=input_names,
        output_names=output_names,
        dynamic_axes=dynamic_axes,
    )
    print(f"  ONNX Export Succeeded: Saved to {output_onnx_path}")

    # 6. Verify ONNX Model Graph
    onnx_model = onnx.load(output_onnx_path)
    onnx.checker.check_model(onnx_model)
    print("  ONNX Graph Verification: Structural check passed.")

    # 7. Numerical Parity Check via ONNX Runtime CPU
    session = ort.InferenceSession(output_onnx_path, providers=["CPUExecutionProvider"])
    ort_inputs = {session.get_inputs()[0].name: dummy_input.numpy()}
    ort_out = session.run(None, ort_inputs)[0]

    max_abs_diff = np.max(np.abs(torch_out - ort_out))
    print(f"  Maximum Absolute Numerical Discrepancy: {max_abs_diff:.6e}")
    assert max_abs_diff < 1e-4, f"Parity failure: discrepancy {max_abs_diff} exceeds 1e-4 tolerance."
    print("  Numerical Parity: PASSED (PyTorch and ONNX Runtime CPU produce identical outputs).")

    # 8. Measure CPU Latency (100 runs)
    latencies = []
    for _ in range(100):
        t0 = time.perf_counter()
        session.run(None, ort_inputs)
        t1 = time.perf_counter()
        latencies.append((t1 - t0) * 1000.0)

    mean_latency = np.mean(latencies)
    p95_latency = np.percentile(latencies, 95)
    fps = 1000.0 / mean_latency
    print(f"  CPU Benchmark (100 runs): {mean_latency:.2f} ms/frame (p95: {p95_latency:.2f} ms) | {fps:.1f} FPS")

    # 9. Compute & Log Checksum
    sha = compute_sha256(output_onnx_path)
    print(f"  SHA-256 Checksum: {sha}")

    # Append to checksums.txt
    checksum_file = Path("checksums.txt")
    with open(checksum_file, "a", encoding="utf-8") as cf:
        cf.write(f"{sha}  {output_onnx_path}\n")
    print(f"  Updated: checksums.txt")
    print("=" * 60 + "\n")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Export PyTorch model to ONNX & verify numerical parity")
    parser.add_argument("--model-type", type=str, default="mobilenet", choices=["custom", "mobilenet"], help="Model architecture")
    parser.add_argument("--checkpoint", type=str, default="ml/models/weights/final_finetuned.pt", help="Path to PyTorch weights")
    parser.add_argument("--output", type=str, default="ml/models/weights/final_model.onnx", help="Path for output ONNX model")
    args = parser.parse_args()

    export_and_verify(args.model_type, args.checkpoint, args.output)
