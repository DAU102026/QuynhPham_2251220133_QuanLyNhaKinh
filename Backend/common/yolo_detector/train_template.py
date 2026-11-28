"""
Standalone Training & Export Script for Plant Disease YOLO Models
Can be run on Google Colab, Kaggle, Local GPU Server, or Cloud VM.

Usage:
  python train_template.py --data dataset.yaml --epochs 100 --model yolo11s.pt --export-onnx
"""

import os
import argparse
import sys


def train_yolo(
    data_yaml: str,
    base_model: str = "yolo11s.pt",
    epochs: int = 100,
    imgsz: int = 640,
    batch: int = 16,
    device: str = "0",
    export_onnx: bool = True,
    output_dir: str = "runs/train"
):
    print("=" * 60)
    print("🌱 GREENHOUSE AI - YOLO PLANT DISEASE TRAINING PIPELINE")
    print("=" * 60)
    print(f"Data config : {data_yaml}")
    print(f"Base model  : {base_model}")
    print(f"Epochs      : {epochs}")
    print(f"Image size  : {imgsz}")
    print(f"Batch size  : {batch}")
    print(f"Device      : {device}")
    print("=" * 60)

    try:
        from ultralytics import YOLO
    except ImportError:
        print("❌ Error: 'ultralytics' is not installed.")
        print("👉 Run: pip install ultralytics")
        sys.exit(1)

    if not os.path.exists(data_yaml):
        print(f"❌ Error: Dataset configuration file not found at: {data_yaml}")
        sys.exit(1)

    # 1. Initialize model with pretrained weights
    print(f"📥 Loading base model {base_model}...")
    model = YOLO(base_model)

    # 2. Train on internal agricultural dataset
    print("🚀 Starting training on internal plant disease dataset...")
    results = model.train(
        data=data_yaml,
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        device=device,
        project=output_dir,
        name="plant_disease_yolo",
        save=True,
        verbose=True
    )

    # 3. Export to ONNX format for lightweight deployment
    best_weights = os.path.join(output_dir, "plant_disease_yolo", "weights", "best.pt")
    if export_onnx and os.path.exists(best_weights):
        print(f"\n📦 Exporting best model ({best_weights}) to ONNX format...")
        trained_model = YOLO(best_weights)
        onnx_file = trained_model.export(format="onnx", dynamic=True, simplify=True)
        print(f"✅ ONNX Model exported successfully: {onnx_file}")
        print("👉 Copy this file to 'Backend_GreenHouse_Django/models/yolo/crop_disease_yolo.onnx' to deploy.")

    print("\n🎉 Training pipeline completed successfully!")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train custom YOLO model for plant disease diagnosis.")
    parser.add_argument("--data", type=str, default="dataset.yaml", help="Path to dataset YAML file")
    parser.add_argument("--model", type=str, default="yolo11s.pt", help="Pretrained YOLO model (yolo11n.pt, yolo11s.pt, etc.)")
    parser.add_argument("--epochs", type=int, default=100, help="Number of training epochs")
    parser.add_argument("--imgsz", type=int, default=640, help="Image size")
    parser.add_argument("--batch", type=int, default=16, help="Batch size")
    parser.add_argument("--device", type=str, default="0", help="CUDA device index or 'cpu'")
    parser.add_argument("--export-onnx", action="store_true", default=True, help="Export best weights to ONNX")
    parser.add_argument("--output", type=str, default="runs/train", help="Directory to save training artifacts")

    args = parser.parse_args()

    train_yolo(
        data_yaml=args.data,
        base_model=args.model,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        export_onnx=args.export_onnx,
        output_dir=args.output
    )
