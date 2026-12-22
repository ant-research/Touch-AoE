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

## Inference

Predict 3D hand pose, hand–object interaction, and tactile response from an egocentric RGB video. The EHI Predictor uses V-JEPA 2.1 ViT-B/16 and a four-frame causal window at 512 × 288. It outputs the newest frame's prediction, including at the start of the clip.

### Install

Use Python 3.10. For CUDA inference, use a PyTorch build compatible with your GPU.

```bash
python3.10 -m venv .venv
source .venv/bin/activate
python -m pip install "numpy==1.23.5" setuptools wheel
python -m pip install --no-build-isolation "chumpy==0.70"
python -m pip install "manotorch @ git+https://github.com/lixiny/manotorch.git"
python -m pip install -e .

git clone https://github.com/Jianyi2004/TouchAnything.git external/TouchAnything
git -C external/TouchAnything checkout d74f9ef5c189a957b7ff72781a0c998e41b45a56
```

Obtain the MANO v1.2 hand models from [MANO](https://mano.is.tue.mpg.de/) under its terms. Put `MANO_LEFT.pkl` and `MANO_RIGHT.pkl` in `external/mano/models/`.

### Run inference

The release checkpoint is **Joint + Pair (Pro-E E3, update 308,256)**. It is planned for Hugging Face distribution. Place the downloaded `touch-aoe-joint-pair-pro-e-e3-u308256.pt` under `weights/`. The runner accepts either the full-state checkpoint or its model-only export.

```bash
touch-aoe-infer \
  --video input.mp4 \
  --checkpoint weights/touch-aoe-joint-pair-pro-e-e3-u308256.pt \
  --mano-root external/mano \
  --touchanything-dir external/TouchAnything \
  --output outputs/predictions.npz
```

- Use `--camera camera.json` to supply intrinsics for a rectified video. For example, `{"K": [[540, 0, 256], [0, 540, 144], [0, 0, 1]]}` defines a camera in the original frame's pixel coordinates. The runner rescales the matrix with the RGB image. Omit this option when calibration is unavailable.
- The runner predicts every decoded frame at the input frame rate. Use 30 fps footage for timing closest to the model's training data.
- Use `--device cpu --batch-size 1` on CPU or decrease `--batch-size` on a GPU with limited memory. Automatic precision uses BF16 on supported CUDA devices and FP32 on CPU. Set `--precision fp32` to select FP32 explicitly.

For use from Python:

```python
from touch_aoe.infer import predict_video
from touch_aoe.model import EHIPredictor

model = EHIPredictor.from_checkpoint(
    "weights/touch-aoe-joint-pair-pro-e-e3-u308256.pt",
    mano_root="external/mano",
    touchanything_dir="external/TouchAnything",
    device="cuda",
)
predictions = predict_video(model, "input.mp4")
```

### Outputs

Each array starts with a frame dimension. `frame_indices` are zero-based and `timestamps` are presentation times in seconds, with `NaN` for missing timestamps. Hand arrays are ordered left, then right.

| Array | Shape per frame | Meaning |
| --- | --- | --- |
| `vertices`, `joints` | `[2,778,3]`, `[2,21,3]` | MANO vertices and joints in camera coordinates, in metres |
| `anchors`, `endpoints`, `field` | `[2,21,3]` each | Surface interaction field (SIF) anchors, predicted object endpoints, and endpoint-minus-anchor vectors, in metres |
| `pose`, `betas` | `[2,48]`, `[2,10]` | MANO axis–angle parameters in radians and shape coefficients |
| `contact`, `intensity` | `[2,778]` each | Contact probability and nonnegative relative tactile response at each vertex |

The code uses [V-JEPA 2.1](https://github.com/facebookresearch/vjepa2), [TouchAnything](https://github.com/Jianyi2004/TouchAnything), and [manotorch](https://github.com/lixiny/manotorch). The bundled V-JEPA files retain their [MIT license](touch_aoe/vendor/vjepa21/LICENSE).
