# Touch-AoE

<h2 align="center">
  Touch-AoE: Joint Tactile and Geometric Modeling<br>of Egocentric Hand Manipulation
</h2>

<p align="center">
  English | <a href="README_zh.md">简体中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/arXiv-Coming%20soon-b31b1b.svg" alt="arXiv coming soon">
  <a href="https://ant-research.github.io/Touch-AoE/"><img src="https://img.shields.io/badge/Project%20Page-Website-1677FF.svg" alt="Project Page"></a>
  <a href="https://huggingface.co/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/Hugging%20Face-Dataset-FFD21E.svg" alt="Touch-AoE on Hugging Face"></a>
  <a href="https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/ModelScope-Dataset-624AFF.svg" alt="Touch-AoE on ModelScope"></a>
</p>

Touch-AoE models how hands approach, touch, and manipulate objects in first-person video. Given RGB video and camera intrinsics, the **Ego Hand Interface (EHI)** predictor estimates hand pose, a surface interaction field (SIF), contact, and relative tactile response on a shared hand mesh.

<p align="center">
  <img src="docs/fig1-touch-aoe-overview.png" width="100%" alt="Touch-AoE combines geometry and tactile measurements, pairs bare and gloved views, and uses EHI predictions to annotate human video for robot learning.">
</p>

**Figure 1. From measured interactions to robot learning.** We pair bare-hand and gloved views of the same action to train the EHI predictor. We then use it to annotate 2,000 hours of egocentric video and evaluate how pretraining on these annotations transfers to a real dexterous robot hand.

FeelFormer-Base uses a V-JEPA 2.1 ViT-B/16 backbone and a causal window of four 512 × 288 frames. It predicts the newest frame, including at the start of the clip.

## Demo

[Download the OakInk2 clip](demo/oakink2.mp4) · [Camera intrinsics](demo/oakink2-camera.json) · [Media attribution and license](demo/NOTICE.md)

![FeelFormer-Base predictions on OakInk2. The panels show input RGB, projected hand joints and surface interaction vectors, and relative tactile response.](demo/oakink2-predictions.gif)

The clip is 4.4 seconds long. The GIF shows model predictions. Its response color scale runs from 0 to 0.3 and is fixed across frames.

## Install

Use Python 3.10. For CUDA inference, use a PyTorch build compatible with your GPU.

```bash
python3.10 -m venv .venv
source .venv/bin/activate
python -m pip install "numpy==1.23.5" setuptools wheel
python -m pip install --no-build-isolation "chumpy==0.70"
python -m pip install "manotorch @ git+https://github.com/lixiny/manotorch.git"
python -m pip install -e .
```

Obtain the MANO v1.2 hand models from [MANO](https://mano.is.tue.mpg.de/) under its terms. Put `MANO_LEFT.pkl` and `MANO_RIGHT.pkl` in `external/mano/models/`.

## Run inference

Place the separately distributed `TouchAoE-FeelFormer-base.pt` under `weights/`. FeelFormer-Base is the **Joint + Pair** model at **epoch 3**, trained with joint tactile and geometry supervision and contact-supervised contrastive learning on paired bare-hand and gloved views. The training mixture includes Pro-E.

Run on the bundled demo:

```bash
touch-aoe-infer \
  --video demo/oakink2.mp4 \
  --camera demo/oakink2-camera.json \
  --checkpoint weights/TouchAoE-FeelFormer-base.pt \
  --mano-root external/mano \
  --output outputs/oakink2.npz
```

For your own rectified RGB video, supply a 3 × 3 camera matrix in the original frame's pixel coordinates, for example `{"K": [[540, 0, 256], [0, 540, 144], [0, 0, 1]]}`. Omit `--camera` if calibration is unavailable. Inference follows the decoded frame rate. Use 30 fps footage for timing closest to the training data.

Use `--device cpu --batch-size 1` on CPU. Automatic precision uses BF16 on supported CUDA devices and FP32 elsewhere. Use `--precision fp32` to select FP32 explicitly.

Or call the Python API:

```python
import json
import numpy as np

from touch_aoe.infer import predict_video
from touch_aoe.model import EHIPredictor

model = EHIPredictor.from_checkpoint(
    "weights/TouchAoE-FeelFormer-base.pt",
    mano_root="external/mano",
    device="cuda",
)
with open("demo/oakink2-camera.json") as stream:
    camera = np.array(json.load(stream)["K"])
predictions = predict_video(model, "demo/oakink2.mp4", camera=camera)
```

## Visualize predictions

Generate the three-panel GIF from the source video, its camera intrinsics, and the prediction archive:

```bash
touch-aoe-visualize \
  --video demo/oakink2.mp4 \
  --camera demo/oakink2-camera.json \
  --predictions outputs/oakink2.npz \
  --response-max 0.3 \
  --output outputs/oakink2-predictions.gif
```

Use `--surface contact` to show the contact head's probabilities. The color scale affects rendering only.

## Outputs

Each array starts with a frame dimension. `frame_indices` are zero-based. `timestamps` are presentation times in seconds, with `NaN` for missing timestamps. The hand axis is ordered left, then right.

| Array | Shape per frame | Meaning |
| --- | --- | --- |
| `vertices`, `joints` | `[2,778,3]`, `[2,21,3]` | MANO mesh vertices and joints in camera coordinates, in metres |
| `anchors`, `endpoints`, `field` | `[2,21,3]` each | Surface interaction field (SIF) anchors, predicted object endpoints, and endpoint-minus-anchor vectors, in metres |
| `pose`, `betas` | `[2,48]`, `[2,10]` | MANO axis–angle parameters in radians and shape coefficients |
| `contact`, `intensity` | `[2,778]` each | Contact probability and nonnegative relative tactile response at each vertex |

Inference uses PyTorch, [V-JEPA 2.1](https://github.com/facebookresearch/vjepa2), and [manotorch](https://github.com/lixiny/manotorch). The tactile head retains the temporal attention and image fusion design from [TouchAnything](https://github.com/Jianyi2004/TouchAnything) through local PyTorch modules. The bundled V-JEPA files retain their [MIT license](touch_aoe/vendor/vjepa21/LICENSE).
