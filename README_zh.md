# Touch-AoE

<h2 align="center">
  Touch-AoE：第一视角手部操作的触觉与几何联合建模
</h2>

<p align="center">
  Touch-AoE: Joint Tactile and Geometric Modeling of Egocentric Hand Manipulation
</p>

<p align="center">
  <a href="README.md">English</a> | 简体中文
</p>

<p align="center">
  <img src="https://img.shields.io/badge/arXiv-Coming%20soon-b31b1b.svg" alt="arXiv 待发布">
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

[下载 OakInk2 视频](demo/oakink2.mp4) · [相机内参](demo/oakink2-camera.json) · [素材来源与许可](demo/NOTICE.md)

![FeelFormer-Base 在 OakInk2 上的预测。从左到右为输入 RGB、投影后的手部关节和表面交互向量，以及相对触觉响应。](demo/oakink2-predictions.gif)

视频长 4.4 秒。GIF 展示模型预测。触觉响应色标固定为 0 到 0.3，所有帧使用同一色标。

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

运行仓库附带的演示视频：

```bash
touch-aoe-infer \
  --video demo/oakink2.mp4 \
  --camera demo/oakink2-camera.json \
  --checkpoint weights/model.pt \
  --mano-root external/mano \
  --output outputs/oakink2.npz
```

如果使用自己的已校正 RGB 视频，请提供原始帧像素坐标下的 3 × 3 相机矩阵，例如 `{"K": [[540, 0, 256], [0, 540, 144], [0, 0, 1]]}`。缺少标定时可省略 `--camera`。推理沿用解码帧率，使用 30 fps 视频时，帧间距最接近训练数据。

CPU 推理可用 `--device cpu --batch-size 1`。自动精度在支持 BF16 的 CUDA 设备上使用 BF16，其余设备使用 FP32。可用 `--precision fp32` 显式选择 FP32。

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

将输入视频、相机内参和预测文件传给可视化命令，生成三栏 GIF：

```bash
touch-aoe-visualize \
  --video demo/oakink2.mp4 \
  --camera demo/oakink2-camera.json \
  --predictions outputs/oakink2.npz \
  --response-max 0.3 \
  --output outputs/oakink2-predictions.gif
```

可用 `--surface contact` 显示接触头预测的概率。颜色刻度仅影响渲染。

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

Touch-AoE 提供两套基准数据。**几何（Geometry）** 包含双目视频及对应的三维手部姿态、物体扫描模型与位姿、表面交互场（SIF）和几何接触标注。**触觉（Tactile）** 包含双目视频及同步实测的手部表面接触状态和相对触觉响应。

<p align="center">
  <img src="docs/fig4b-touch-aoe-gt.png" width="100%" alt="Touch-AoE GT 共 645 段录像，合计 24 小时。几何基准同步采集双目视频与动捕数据，触觉基准同步采集双目视频与触觉手套数据。">
</p>

从 [Hugging Face](https://huggingface.co/datasets/inclusionAI/Touch-AoE) 或 [ModelScope](https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE) 下载两套数据（约 **186 GB**，不含模型权重），任选以下一种方式：

```bash
# Hugging Face
python -m pip install huggingface_hub
hf download inclusionAI/Touch-AoE --repo-type dataset --local-dir ../Touch-AoE-data --exclude 'weights/*'
```

```bash
# ModelScope
python -m pip install modelscope
modelscope download inclusionAI/Touch-AoE --repo-type dataset --local-dir ../Touch-AoE-data --exclude 'weights/*'
```

启动[可视化工具](https://huggingface.co/datasets/inclusionAI/Touch-AoE/blob/main/examples/view.py)，在浏览器中打开终端打印的网址，即可对照视频查看标注：

```bash
cd ../Touch-AoE-data
python -m pip install numpy opencv-python-headless
python examples/view.py .
```

如需用 Python 读取几何和触觉标注，请参阅[数据读取示例](https://huggingface.co/datasets/inclusionAI/Touch-AoE#read-the-data-in-python)或下载目录中的 `README.md`。

## 引用

如果Touch-AoE对您有帮助，请引用我们的工作：

```bibtex
@misc{yang2026touchaoe,
  title  = {{Touch-AoE}: Joint Tactile and Geometric Modeling of Egocentric Hand Manipulation},
  author = {Yang, Yifan and Jin, Yanlin and Yang, Bowen and Wang, Yunliang and
            Li, Zishuo and Zhou, Zhaowen and Miao, Changtao and Zhang, Zhao and
            Zhang, Qun and Xu, Yingtian and Zhang, Bo and Li, Zhe and Zhu, Kai},
  year   = {2026},
  url    = {https://ant-research.github.io/Touch-AoE/}
}
```
