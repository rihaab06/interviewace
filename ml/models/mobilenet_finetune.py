"""
InterviewAce MobileNetV3-Small Transfer Learning Architecture
=============================================================
A transfer-learning architecture using MobileNetV3-Small pretrained on ImageNet,
adapted for 96x96 single-channel grayscale facial delivery proxy classification.

Channel Strategy:
  - Input tensor shape is (B, 1, 96, 96).
  - Forward pass replicates channel (1 -> 3) across RGB dim so that the ImageNet
    convolutional filters (edge and texture detectors) function without weight distortion.

Fine-Tuning Strategy:
  - Stage A (Frozen): Freeze all backbone feature extractors. Train only the custom
    classifier head for 5 epochs with higher learning rate (1e-3).
  - Stage B (Unfrozen): Unfreeze top bottleneck blocks and train end-to-end with low
    learning rate (1e-4) to prevent catastrophic forgetting.

Viva Defense:
  - MobileNetV3-Small uses depthwise separable convolutions and squeeze-and-excitation (SE)
    blocks, achieving high representational capacity with only ~1.5M parameters.
  - Replicating 1 to 3 channels allows direct transfer of ImageNet low-level filters while
    preserving single-channel grayscale input for webcam inference.
"""

import torch
import torch.nn as nn
from torchvision.models import mobilenet_v3_small, MobileNet_V3_Small_Weights

class MobileNetFacialClassifier(nn.Module):
    def __init__(self, num_classes: int = 3, pretrained: bool = True):
        super().__init__()
        self.num_classes = num_classes

        # Load MobileNetV3-Small backbone
        weights = MobileNet_V3_Small_Weights.DEFAULT if pretrained else None
        base_model = mobilenet_v3_small(weights=weights)

        # Feature extractor backbone
        self.features = base_model.features

        # Global pooling
        self.avgpool = nn.AdaptiveAvgPool2d((1, 1))

        # Replace classification head
        # MobileNetV3-Small feature output dimension is 576 channels
        in_features = 576
        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Linear(in_features, 256),
            nn.Hardswish(inplace=True),
            nn.Dropout(p=0.3),
            nn.Linear(256, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # Handle 1-channel grayscale input by replicating across 3 channels
        if x.shape[1] == 1:
            x = x.repeat(1, 3, 1, 1)

        x = self.features(x)
        x = self.avgpool(x)
        logits = self.classifier(x)
        return logits

    def freeze_backbone(self):
        """Freezes all feature extractor layers for initial head training."""
        for param in self.features.parameters():
            param.requires_grad = False
        for param in self.classifier.parameters():
            param.requires_grad = True

    def unfreeze_top_layers(self, num_blocks: int = 3):
        """
        Unfreezes the top N bottleneck blocks of the backbone for fine-tuning.
        MobileNetV3-Small features has 13 sequential blocks (indices 0 to 12).
        """
        # Ensure all are frozen first
        self.freeze_backbone()
        total_layers = len(self.features)
        start_idx = max(0, total_layers - num_blocks)
        for i in range(start_idx, total_layers):
            for param in self.features[i].parameters():
                param.requires_grad = True

    def unfreeze_all(self):
        """Unfreezes all layers for full fine-tuning."""
        for param in self.parameters():
            param.requires_grad = True

    def count_parameters(self) -> int:
        return sum(p.numel() for p in self.parameters() if p.requires_grad)

    def count_total_parameters(self) -> int:
        return sum(p.numel() for p in self.parameters())


def create_mobilenet_model(num_classes: int = 3, pretrained: bool = True) -> MobileNetFacialClassifier:
    return MobileNetFacialClassifier(num_classes=num_classes, pretrained=pretrained)


if __name__ == "__main__":
    model = create_mobilenet_model(num_classes=3, pretrained=False)
    dummy_input = torch.randn(2, 1, 96, 96)
    out = model(dummy_input)
    print("MobileNetV3-Small Facial Classifier Smoke Test:")
    print(f"  Input Shape:  {dummy_input.shape}")
    print(f"  Output Shape: {out.shape}")
    print(f"  Total Parameters:     {model.count_total_parameters():,}")
    model.freeze_backbone()
    print(f"  Trainable (Frozen):   {model.count_parameters():,}")
    model.unfreeze_top_layers(3)
    print(f"  Trainable (Top-3):    {model.count_parameters():,}")
    assert out.shape == (2, 3), f"Expected shape (2, 3), got {out.shape}"
    print("  Assertion Passed: Output shape matches num_classes=3.")
