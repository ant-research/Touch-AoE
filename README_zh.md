<h1 align="center"><img src="docs/touch-aoe-title.svg" alt="Touch-AoE" width="320"></h1>

<h2 align="center">
  Touch-AoE：第一视角手部操作的触觉与几何联合建模
</h2>

<p align="center">
  Touch-AoE: Joint Tactile and Geometric Modeling of Egocentric Hand Manipulation
</p>

<p align="center">
  蚂蚁数字科技 天玑实验室
</p>

<p align="center">
  <a href="README.md">English</a> | 简体中文 &nbsp;·&nbsp; <a href="#微信交流群">微信交流群</a>
</p>

<p align="center">
  <a href="https://arxiv.org/abs/2612.37032"><img src="https://img.shields.io/badge/arXiv-2612.37032-b31b1b.svg" alt="arXiv:2612.37032"></a>
  <a href="https://ant-research.github.io/Touch-AoE/"><img src="https://img.shields.io/badge/Project%20Page-Website-1677FF.svg" alt="项目主页"></a>
  <a href="https://huggingface.co/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/Hugging%20Face-Dataset-FFD21E.svg" alt="Hugging Face 上的 Touch-AoE 数据集"></a>
  <a href="https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/ModelScope-Dataset-624AFF.svg" alt="ModelScope 上的 Touch-AoE 数据集"></a>
</p>

Touch-AoE 通过第一视角视频研究手在靠近、接触和操作物体时的几何与触觉变化。给定 RGB 视频和相机内参，**Ego Hand Interface（EHI）** 预测器在同一手部网格上联合估计手部姿态、表面交互场（SIF）、接触状态和相对触觉响应。

<p align="center">
  <img src="docs/fig1-touch-aoe-overview.png" width="100%" alt="Touch-AoE 框架，包括 EHI 表征、FeelFormer、双向外观配对、Touch-AoE GT、标注及灵巧手迁移。">
</p>

**图 1. Touch-AoE 框架。** FeelFormer 从第一视角视频联合预测几何与触觉。图中展示了 EHI 表征、双向外观配对、数据与标注，以及向灵巧机器人手的迁移。

FeelFormer-Base 使用 V-JEPA 2.1 ViT-B/16 骨干，输入为 512 × 288 的四帧因果窗口。模型预测每个窗口的最后一帧，视频开头也会输出预测。

## 演示

每行从左到右依次为 **RGB 原视频、手部姿态（Pose）、表面交互场（SIF）、接触概率（Contact）和相对触觉响应（Response）**。青色和橙色网格分别表示左手和右手。最后两列用固定掌图展示接触位置和响应强度。点击预览可查看完整视频。

**OakInk2 · 操作容器**　[完整预测（4.4 秒）](demo/oakink2-predictions.mp4) · [RGB](demo/oakink2.mp4) · [相机内参](demo/oakink2-camera.json)

[![OakInk2 双手操作容器时的五栏同步预测](demo/oakink2-predictions.gif)](demo/oakink2-predictions.mp4)

**Open-AoE · 整理抽屉中的物品**　[完整预测（18 秒）](demo/open-aoe-predictions.mp4) · [RGB](demo/open-aoe.mp4) · [相机内参](demo/open-aoe-camera.json)

[![Open-AoE 双手整理抽屉中物品时的五栏同步预测](demo/open-aoe-predictions.gif)](demo/open-aoe-predictions.mp4)

两条视频均使用下方命令和 FeelFormer-Base 发布权重生成。Open-AoE 片段没有真实标注。[素材来源与许可](demo/NOTICE.md)

## 安装

使用 Python 3.10。若使用 CUDA 推理，请安装与显卡兼容的 PyTorch。

```bash
python3.10 -m venv .venv
source .venv/bin/activate
python -m pip install "numpy==1.23.5" setuptools wheel
python -m pip install --no-build-isolation "chumpy==0.70"
python -m pip install "manotorch @ git+https://github.com/lixiny/manotorch.git"
python -m pip install -e .
```

按 [MANO](https://mano.is.tue.mpg.de/) 的条款获取 MANO v1.2 手模型。将 `MANO_LEFT.pkl` 和 `MANO_RIGHT.pkl` 放入 `external/mano/models/`。

根据下载平台安装相应的命令行工具：Hugging Face 使用 `python -m pip install huggingface_hub`，ModelScope 使用 `python -m pip install modelscope`。

## 运行推理

### 下载预训练权重

**FeelFormer-Base** 预训练权重已发布至 [Hugging Face](https://huggingface.co/datasets/inclusionAI/Touch-AoE) 和 [ModelScope](https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE)。在仓库根目录下执行以下任一命令即可下载。

```bash
# Hugging Face
hf download inclusionAI/Touch-AoE --repo-type dataset --local-dir . --include 'weights/*'

# ModelScope
modelscope download inclusionAI/Touch-AoE --repo-type dataset --local-dir . --include 'weights/*'
```

### 视频推理

使用带相机内参的 OakInk2 视频运行推理：

```bash
touch-aoe-infer \
  --video demo/oakink2.mp4 \
  --camera demo/oakink2-camera.json \
  --precision fp32 \
  --checkpoint weights/model.pt \
  --mano-root external/mano \
  --output outputs/oakink2.npz
```

使用 Open-AoE 片段及对应的相机内参运行推理：

```bash
touch-aoe-infer \
  --video demo/open-aoe.mp4 \
  --camera demo/open-aoe-camera.json \
  --precision fp32 \
  --checkpoint weights/model.pt \
  --mano-root external/mano \
  --output outputs/open-aoe.npz
```

如果使用自己的已校正 RGB 视频，请提供原始帧像素坐标下的 3 × 3 相机矩阵，例如 `{"K": [[540, 0, 256], [0, 540, 144], [0, 0, 1]]}`。缺少标定时可省略 `--camera`。推理沿用解码帧率，使用 30 fps 视频时，帧间距最接近训练数据。

CPU 推理可用 `--device cpu --batch-size 1`。自动精度在支持 BF16 的 CUDA 设备上使用 BF16，其余设备使用 FP32。两条演示均使用 FP32 和默认批大小 4。不同硬件或软件版本可能造成细微差异。

也可以使用 Python 接口：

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

## 可视化预测

用上一步的预测文件生成两条五栏同步视频：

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

五栏视图需要相机内参来投影手部网格和 SIF。掌图仅在接触概率 ≥ 0.5 的顶点显示响应，默认色标为 0–1。可用 `--response-max` 调整色标，预测文件保持不变。

将输出扩展名改为 `.gif` 可生成完整动图，也可[复现 README 中的短预览](demo/NOTICE.md#reproducing-the-previews)。使用 `--surface contact` 或 `--surface response` 可切换到原三栏布局。

## 输出

每个数组的第一维为帧。`frame_indices` 从 0 开始。`timestamps` 是以秒为单位的显示时间，缺失时为 `NaN`。双手的顺序为左手、右手。

| 数组 | 每帧形状 | 含义 |
| --- | --- | --- |
| `vertices`、`joints` | `[2,778,3]`、`[2,21,3]` | 相机坐标系中的 MANO 网格顶点和关节，单位为米 |
| `anchors`、`endpoints`、`field` | 均为 `[2,21,3]` | 表面交互场（SIF）的锚点、预测物体端点和端点减锚点得到的向量，单位为米 |
| `pose`、`betas` | `[2,48]`、`[2,10]` | MANO 轴角参数和形状系数，轴角单位为弧度 |
| `contact`、`intensity` | 均为 `[2,778]` | 每个手部顶点的接触概率和非负相对触觉响应 |

推理使用 PyTorch、[V-JEPA 2.1](https://github.com/facebookresearch/vjepa2) 和 [manotorch](https://github.com/lixiny/manotorch)。随仓库分发的 V-JEPA 源码保留其 [MIT 许可证](touch_aoe/vendor/vjepa21/LICENSE)。

## 数据集

### FeelFormer 伪标签

**TouchAoE-PLabels-100h** 现已在 [Hugging Face](https://huggingface.co/datasets/inclusionAI/Touch-AoE/blob/main/pseudo_labels/README.md) 和 [ModelScope](https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE#download-100h) 开放下载。该版本包含 **28,047 个片段、10,726,364 个标注帧**，覆盖 EgoDex、Open-AoE、HumanCOIN L1 和 NVIDIA Human-1M 各 25 小时的视频。

FeelFormer 预测手部姿态、表面交互场（SIF）、接触和相对触觉响应。任选以下一条命令下载 100 小时版伪标签（约 **62.4 GB**）。原始视频需从各数据源另行获取。

```bash
# Hugging Face
hf download inclusionAI/Touch-AoE --repo-type dataset --include 'pseudo_labels/*' --local-dir ../Touch-AoE-data

# ModelScope
modelscope download inclusionAI/Touch-AoE --repo-type dataset --include 'pseudo_labels/*' --local-dir ../Touch-AoE-data
```

### 几何与触觉真值基准

Touch-AoE 提供两套基准数据。**几何（Geometry）** 包含双目视频及对应的三维手部姿态、物体扫描模型与位姿、表面交互场（SIF）和几何接触标注。**触觉（Tactile）** 包含双目视频及同步实测的手部表面接触状态和相对触觉响应。

<p align="center">
  <img src="docs/fig4b-touch-aoe-gt.png" width="100%" alt="Touch-AoE GT 共 645 段录像，合计 24 小时。几何基准同步采集双目视频与动捕数据，触觉基准同步采集双目视频与触觉手套数据。">
</p>

从 [Hugging Face](https://huggingface.co/datasets/inclusionAI/Touch-AoE) 或 [ModelScope](https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE) 下载两套数据（约 **186 GB**，不含模型权重和伪标签），任选以下一种方式：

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

启动[可视化工具](https://huggingface.co/datasets/inclusionAI/Touch-AoE/blob/main/examples/view.py)，在浏览器中打开终端打印的网址，即可对照视频查看标注：

```bash
cd ../Touch-AoE-data
python -m pip install numpy opencv-python-headless
python examples/view.py .
```

如需用 Python 读取几何和触觉标注，请参阅[数据读取示例](https://huggingface.co/datasets/inclusionAI/Touch-AoE#read-the-data-in-python)或下载目录中的 `README.md`。

## 微信交流群

用微信扫码加入 Open-AoE 与 Touch-AoE 技术交流群，交流研究想法，或咨询数据集使用、模型推理和结果可视化等问题。

<p align="center">
  <img src="docs/wechat-group.png" width="228" alt="Open-AoE 与 Touch-AoE 技术交流群二维码"><br>
  <sub>请在 2026 年 12 月 30 日前扫码入群。</sub>
</p>

## 引用

如果Touch-AoE对您有帮助，请引用我们的工作：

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
