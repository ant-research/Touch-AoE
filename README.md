<h1 align="center"><img src="docs/touch-aoe-title.svg" alt="Touch-AoE" width="320"></h1>

<h2 align="center">
  Touch-AoE: Joint Tactile and Geometric Modeling<br>of Egocentric Hand Manipulation
</h2>

<p align="center">
  by Ant Digital Technologies’ Phecda Lab
</p>

<p align="center">
  English | <a href="README_zh.md">简体中文</a> &nbsp;·&nbsp; <a href="#wechat-group">WeChat Group</a>
</p>

<p align="center">
  <a href="https://arxiv.org/abs/2612.37032"><img src="https://img.shields.io/badge/arXiv-2612.37032-b31b1b.svg" alt="arXiv:2612.37032"></a>
  <a href="https://ant-research.github.io/Touch-AoE/"><img src="https://img.shields.io/badge/Project%20Page-Website-1677FF.svg" alt="Project Page"></a>
  <a href="https://huggingface.co/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/Hugging%20Face-Dataset-FFD21E.svg" alt="Touch-AoE on Hugging Face"></a>
  <a href="https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/ModelScope-Dataset-624AFF.svg" alt="Touch-AoE on ModelScope"></a>
</p>

Touch-AoE models how hands approach, touch, and manipulate objects in first-person video. Given RGB video and camera intrinsics, the **Ego Hand Interface (EHI)** predictor estimates hand pose, a surface interaction field (SIF), contact, and relative tactile response on a shared hand mesh.

<p align="center">
  <img src="docs/fig1-touch-aoe-overview.png" width="100%" alt="Touch-AoE framework with the Ego Hand Interface, FeelFormer, bidirectional appearance pairing, Touch-AoE GT, annotations, and dexterous hand transfer.">
</p>

**Figure 1. Touch-AoE framework.** FeelFormer jointly predicts geometry and touch from egocentric video. The overview shows the Ego Hand Interface, bidirectional pairing, data and annotations, and transfer to a dexterous robot hand.

FeelFormer-Base uses a V-JEPA 2.1 ViT-B/16 backbone and a causal window of four 512 × 288 frames. It predicts the newest frame, including at the start of the clip.

## Demo

Each row shows **RGB, Pose, SIF, Contact, and Response** at the same instant. Cyan and orange meshes track the left and right hands. The two palm views show contact probability in green and relative tactile response in warm colors. Click a preview for the full video.

**OakInk2 · Handling a container**　[Full predictions (4.4 s)](demo/oakink2-predictions.mp4) · [RGB](demo/oakink2.mp4) · [Camera intrinsics](demo/oakink2-camera.json)

[![Five synchronized views of two hands manipulating a container in OakInk2](demo/oakink2-predictions.gif)](demo/oakink2-predictions.mp4)

**Open-AoE · Organizing a drawer**　[Full predictions (18 s)](demo/open-aoe-predictions.mp4) · [RGB](demo/open-aoe.mp4) · [Camera intrinsics](demo/open-aoe-camera.json)

[![Five synchronized views of hands sorting items in a drawer in Open-AoE](demo/open-aoe-predictions.gif)](demo/open-aoe-predictions.mp4)

Both videos use the released FeelFormer-Base weights and the commands below. The Open-AoE clip has no ground-truth labels. [Media credits and licenses](demo/NOTICE.md)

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

Install the CLI for your preferred download platform: `python -m pip install huggingface_hub` for Hugging Face or `python -m pip install modelscope` for ModelScope.

## Run inference

### Download pretrained weights

The pretrained **FeelFormer-Base** checkpoint is available on [Hugging Face](https://huggingface.co/datasets/inclusionAI/Touch-AoE) and [ModelScope](https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE). Run either command below from the repository root.

```bash
# Hugging Face
hf download inclusionAI/Touch-AoE --repo-type dataset --local-dir . --include 'weights/*'

# ModelScope
modelscope download inclusionAI/Touch-AoE --repo-type dataset --local-dir . --include 'weights/*'
```

### Predict from video

Run on the calibrated OakInk2 clip:

```bash
touch-aoe-infer \
  --video demo/oakink2.mp4 \
  --camera demo/oakink2-camera.json \
  --precision fp32 \
  --checkpoint weights/model.pt \
  --mano-root external/mano \
  --output outputs/oakink2.npz
```

Run on the calibrated Open-AoE clip:

```bash
touch-aoe-infer \
  --video demo/open-aoe.mp4 \
  --camera demo/open-aoe-camera.json \
  --precision fp32 \
  --checkpoint weights/model.pt \
  --mano-root external/mano \
  --output outputs/open-aoe.npz
```

For your own rectified RGB video, supply a 3 × 3 camera matrix in the original frame's pixel coordinates, for example `{"K": [[540, 0, 256], [0, 540, 144], [0, 0, 1]]}`. Omit `--camera` if calibration is unavailable. Inference follows the decoded frame rate. Use 30 fps footage for timing closest to the training data.

Use `--device cpu --batch-size 1` on CPU. Automatic precision uses BF16 on supported CUDA devices and FP32 elsewhere. Both previews use FP32 and the default batch size of 4. Small differences are possible across hardware and software versions.

Or call the Python API:

```python
import json
import numpy as np

from touch_aoe.infer import predict_video
from touch_aoe.model import EHIPredictor

model = EHIPredictor.from_checkpoint(
    "weights/model.pt",
    mano_root="external/mano",
    device="cuda",
)
with open("demo/oakink2-camera.json") as stream:
    camera = np.array(json.load(stream)["K"])
predictions = predict_video(model, "demo/oakink2.mp4", camera=camera)
```

## Visualize predictions

Reproduce both five-panel videos from the predictions above:

```bash
touch-aoe-visualize \
  --video demo/oakink2.mp4 \
  --camera demo/oakink2-camera.json \
  --predictions outputs/oakink2.npz \
  --mano-root external/mano \
  --output outputs/oakink2-predictions.mp4

touch-aoe-visualize \
  --video demo/open-aoe.mp4 \
  --camera demo/open-aoe-camera.json \
  --predictions outputs/open-aoe.npz \
  --mano-root external/mano \
  --output outputs/open-aoe-predictions.mp4
```

The five-panel view requires camera intrinsics to project the mesh and SIF. The palm maps display response at vertices with contact probability ≥ 0.5. The default scale is 0–1. Adjust it with `--response-max` without changing the prediction archive.

Use a `.gif` extension for a full-length animation or [recreate the short README previews](demo/NOTICE.md#reproducing-the-previews). Pass `--surface contact` or `--surface response` for the original three-panel layout.

## Outputs

Each array starts with a frame dimension. `frame_indices` are zero-based. `timestamps` are presentation times in seconds, with `NaN` for missing timestamps. The hand axis is ordered left, then right.

| Array | Shape per frame | Meaning |
| --- | --- | --- |
| `vertices`, `joints` | `[2,778,3]`, `[2,21,3]` | MANO mesh vertices and joints in camera coordinates, in metres |
| `anchors`, `endpoints`, `field` | `[2,21,3]` each | Surface interaction field (SIF) anchors, predicted object endpoints, and endpoint-minus-anchor vectors, in metres |
| `pose`, `betas` | `[2,48]`, `[2,10]` | MANO axis–angle parameters in radians and shape coefficients |
| `contact`, `intensity` | `[2,778]` each | Contact probability and nonnegative relative tactile response at each vertex |

Inference uses PyTorch, [V-JEPA 2.1](https://github.com/facebookresearch/vjepa2), and [manotorch](https://github.com/lixiny/manotorch). The bundled V-JEPA files retain their [MIT license](touch_aoe/vendor/vjepa21/LICENSE).

## Dataset

### FeelFormer Pseudo Labels

**TouchAoE-PLabels-100h** is now available on [Hugging Face](https://huggingface.co/datasets/inclusionAI/Touch-AoE/blob/main/pseudo_labels/README.md) and [ModelScope](https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE#download-100h). It covers **28,047 clips and 10,726,364 labeled frames**, with 25 hours each from EgoDex, Open-AoE, HumanCOIN L1, and NVIDIA Human-1M.

FeelFormer predicts hand pose, surface interaction fields (SIF), contact, and relative tactile response. Run either command to download the 100-hour pseudo labels (about **62.4 GB**). Obtain the original videos separately from each provider.

```bash
# Hugging Face
hf download inclusionAI/Touch-AoE --repo-type dataset --include 'pseudo_labels/*' --local-dir ../Touch-AoE-data

# ModelScope
modelscope download inclusionAI/Touch-AoE --repo-type dataset --include 'pseudo_labels/*' --local-dir ../Touch-AoE-data
```

### Geometry and Tactile Ground-Truth Benchmarks

Touch-AoE provides two benchmarks. **Geometry** pairs stereo video with 3D hand pose, object scans and poses, SIF, and geometric contact. **Tactile** pairs stereo video with measured contact and relative tactile response on the hand surface.

<p align="center">
  <img src="docs/fig4b-touch-aoe-gt.png" width="100%" alt="Touch-AoE GT pairs stereo video with motion capture for geometry and glove measurements for touch across 645 recordings totaling 24 hours.">
</p>

Download both benchmarks (about **186 GB**, excluding model weights and pseudo labels) from [Hugging Face](https://huggingface.co/datasets/inclusionAI/Touch-AoE) or [ModelScope](https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE):

```bash
# Hugging Face
python -m pip install huggingface_hub
hf download inclusionAI/Touch-AoE --repo-type dataset --local-dir ../Touch-AoE-data --exclude 'weights/*' 'pseudo_labels/*' 'pseudo_labels_mini/*'
```

```bash
# ModelScope
python -m pip install modelscope
modelscope download inclusionAI/Touch-AoE --repo-type dataset --local-dir ../Touch-AoE-data --exclude 'weights/*' 'pseudo_labels/*' 'pseudo_labels_mini/*'
```

To browse the annotations alongside the videos, launch the [viewer](https://huggingface.co/datasets/inclusionAI/Touch-AoE/blob/main/examples/view.py) and open the URL printed in the terminal:

```bash
cd ../Touch-AoE-data
python -m pip install numpy opencv-python-headless
python examples/view.py .
```

See the [Python examples](https://huggingface.co/datasets/inclusionAI/Touch-AoE#read-the-data-in-python) for loading Geometry and Tactile annotations, or open `README.md` in the downloaded folder.

## WeChat Group

Scan the QR code in WeChat to join the Open-AoE and Touch-AoE group. Discuss research ideas or ask for help using the datasets, running inference, or visualizing predictions.

<p align="center">
  <img src="docs/wechat-group.png" width="228" alt="QR code for the Open-AoE and Touch-AoE WeChat group"><br>
  <sub>Scan before December 30, 2026.</sub>
</p>

## Citation

If you find Touch-AoE useful, please kindly cite our work:

```bibtex
@misc{yang2026touchaoe,
  title  = {{Touch-AoE}: Joint Tactile and Geometric Modeling of Egocentric Hand Manipulation},
  author = {Yang, Yifan and Jin, Yanlin and Yang, Bowen and Wang, Yunliang and
            Li, Zishuo and Zhou, Zhaowen and Miao, Changtao and Zhang, Zhao and
            Zhang, Qun and Xu, Yingtian and Zhang, Bo and Li, Zhe and Zhu, Kai},
  year   = {2026},
  eprint = {2612.37032},
  archivePrefix = {arXiv},
  primaryClass = {cs.RO},
  url    = {https://arxiv.org/abs/2612.37032}
}
```
