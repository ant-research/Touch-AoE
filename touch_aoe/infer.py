"""Predict the latest pose, SIF, contact and response in each causal RGB window."""

import argparse
from collections import deque
import json
from pathlib import Path

import av
import numpy as np
import torch

from .model import IMAGE_HEIGHT, IMAGE_WIDTH, EHIPredictor


def frames(video, camera):
    with av.open(str(video)) as container:
        history = deque(maxlen=4)
        for index, frame in enumerate(container.decode(video=0)):
            rgb = frame.reformat(
                width=IMAGE_WIDTH, height=IMAGE_HEIGHT, format="rgb24"
            ).to_ndarray()
            matrix = np.zeros((3, 3), dtype=np.float32)
            if camera is not None:
                matrix = (
                    np.diag(
                        (IMAGE_WIDTH / frame.width, IMAGE_HEIGHT / frame.height, 1.0)
                    )
                    @ camera
                ).astype(np.float32)
            timestamp = float(frame.time) if frame.time is not None else np.nan
            history.append((rgb, matrix))
            pad = 4 - len(history)
            window = [history[-1]] * pad + list(history)
            yield (
                index,
                timestamp,
                np.stack([x[0] for x in window]),
                np.stack([x[1] for x in window]),
                np.arange(4) >= pad,
            )


def chunks(values, size):
    result = []
    for value in values:
        result.append(value)
        if len(result) == size:
            yield result
            result = []
    if result:
        yield result


def read_camera(file):
    if file is None:
        return None
    camera = np.asarray(json.loads(file.read_text())["K"], dtype=np.float64)
    if (
        camera.shape != (3, 3)
        or not np.isfinite(camera).all()
        or min(camera[0, 0], camera[1, 1]) <= 0
        or np.linalg.det(camera[:2, :2]) <= 0
        or not np.allclose(camera[2], [0, 0, 1])
    ):
        raise ValueError("Camera JSON must contain a valid 3 by 3 K matrix")
    return camera


def predict_video(model, video, *, camera=None, batch_size=4, precision="auto"):
    """Run a causal window for each decoded frame and return NumPy predictions.

    The optional camera matrix describes the original image's pixel coordinates.
    The model's parameter device determines where inference runs.
    """
    if batch_size < 1:
        raise ValueError("Batch size must be positive")
    device = next(model.parameters()).device
    supports_bf16 = (
        device.type == "cuda" and torch.cuda.get_device_capability(device)[0] >= 8
    )
    if precision not in ("auto", "fp32", "bf16"):
        raise ValueError("Precision must be auto, fp32, or bf16")
    if precision == "bf16" and not supports_bf16:
        raise ValueError("BF16 requires a compatible CUDA GPU")
    use_bf16 = supports_bf16 and precision != "fp32"
    results = {}
    with (
        torch.inference_mode(),
        torch.autocast(device.type, dtype=torch.bfloat16, enabled=use_bf16),
    ):
        for chunk in chunks(frames(video, camera), batch_size):
            indices, timestamps, rgb, matrices, observed = zip(*chunk)
            history = torch.from_numpy(np.stack(observed)).to(device)
            prediction = model(
                torch.from_numpy(np.stack(rgb)).permute(0, 1, 4, 2, 3).to(device),
                frame_valid=history,
                K=torch.from_numpy(np.stack(matrices)).to(device),
                K_valid=history if camera is not None else torch.zeros_like(history),
            )
            output = {
                name: prediction[name].float().cpu().numpy()
                for name in (
                    "vertices",
                    "joints",
                    "anchors",
                    "endpoints",
                    "field",
                    "pose",
                    "betas",
                    "intensity",
                )
            }
            output["contact"] = prediction["contact_logits"].sigmoid().cpu().numpy()
            output["frame_indices"] = np.asarray(indices)
            output["timestamps"] = np.asarray(timestamps)
            for name, value in output.items():
                results.setdefault(name, []).append(value)
    if not results:
        raise ValueError("The input video has no readable frames")
    return {name: np.concatenate(parts) for name, parts in results.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument(
        "--camera", type=Path, help="JSON camera intrinsics for the original video"
    )
    parser.add_argument("--mano-root", required=True, type=Path)
    # Accept the old flag so existing inference commands also work.
    parser.add_argument("--touchanything-dir", type=Path, help=argparse.SUPPRESS)
    parser.add_argument(
        "--checkpoint", required=True, type=Path, help="Local Joint + Pair checkpoint"
    )
    parser.add_argument(
        "--output", required=True, type=Path, help="Destination .npz file"
    )
    parser.add_argument("--batch-size", type=int, default=4)
    parser.add_argument(
        "--device", default="cuda" if torch.cuda.is_available() else "cpu"
    )
    parser.add_argument("--precision", choices=("auto", "fp32", "bf16"), default="auto")
    args = parser.parse_args()
    if args.batch_size < 1:
        parser.error("--batch-size must be positive")
    if args.output.suffix != ".npz":
        parser.error("--output must end with .npz")
    camera = read_camera(args.camera)
    model = EHIPredictor.from_checkpoint(
        args.checkpoint,
        mano_root=args.mano_root,
        device=args.device,
    )
    output = predict_video(
        model,
        args.video,
        camera=camera,
        batch_size=args.batch_size,
        precision=args.precision,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(args.output, **output)
    print(f"Wrote {len(output['frame_indices'])} predictions to {args.output}")


if __name__ == "__main__":
    main()
