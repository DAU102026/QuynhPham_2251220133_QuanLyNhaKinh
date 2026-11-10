"""
Model Context Protocol (MCP) Server for YOLO Agricultural Disease Diagnosis
Enables external agents, tools, or MCP clients to invoke YOLO plant disease inspection directly.

Run standalone via CLI:
  python -m common.yolo_detector.mcp_server
"""

import sys
import json
import asyncio
from typing import Any, Dict

try:
    from mcp.server.fastmcp import FastMCP
    mcp = FastMCP("YoloPlantDoctor")
except ImportError:
    # If fastmcp is not available, we define a fallback interface
    mcp = None

from common.yolo_detector.detector import get_yolo_detector
from common.yolo_detector.labels import DEFAULT_DISEASE_LABELS, get_disease_metadata


if mcp is not None:
    @mcp.tool()
    def yolo_diagnose_leaf(image_source: str) -> str:
        """
        Inspect a crop leaf image for pests and diseases using the internal YOLO deep learning model.
        Args:
            image_source: Local file path, URL, or base64 string of the plant leaf image.
        Returns:
            JSON string containing detected diseases, bounding boxes, confidence score, and treatment.
        """
        detector = get_yolo_detector()
        result = detector.detect(image_source)
        # Avoid huge base64 in MCP text response if not needed, truncate or provide indicator
        summary = {
            "success": result.get("success"),
            "detected": result.get("detected"),
            "disease_name": result.get("disease_name"),
            "scientific_name": result.get("scientific_name"),
            "confidence": result.get("confidence"),
            "severity": result.get("severity"),
            "pathogen_type": result.get("pathogen_type"),
            "treatment": result.get("treatment"),
            "greenhouse_actions": result.get("greenhouse_actions"),
            "detections_count": result.get("detections_count"),
            "bounding_boxes": result.get("bounding_boxes"),
            "has_annotated_image": bool(result.get("annotated_image_base64"))
        }
        return json.dumps(summary, ensure_ascii=False, indent=2)

    @mcp.tool()
    def list_supported_diseases() -> str:
        """
        List all plant diseases and pests currently recognized by the internal YOLO agricultural model.
        """
        diseases = [
            {
                "id": meta["id"],
                "name": meta["name"],
                "crop": meta["crop"],
                "severity": meta["severity"]
            }
            for meta in DEFAULT_DISEASE_LABELS.values()
        ]
        return json.dumps(diseases, ensure_ascii=False, indent=2)

    @mcp.tool()
    def get_disease_treatment_guide(disease_name: str) -> str:
        """
        Get organic VietGAP and chemical treatment guidelines for a specific crop disease.
        """
        meta = get_disease_metadata(disease_name)
        return json.dumps(meta, ensure_ascii=False, indent=2)


def main():
    if mcp is None:
        print("MCP library not available. Please install with: pip install mcp")
        sys.exit(1)
    print("🚀 Starting YOLO Plant Doctor MCP Server (STDIO Mode)...")
    mcp.run()


if __name__ == "__main__":
    main()
