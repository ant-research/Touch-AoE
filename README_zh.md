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
  <img src="docs/fig1-touch-aoe-overview.png" width="100%" alt="Touch-AoE 结合几何与触觉测量，配对裸手和戴手套的画面，并用 EHI 预测结果为机器人学习标注人类操作视频。">
</p>

**图 1. 从实测交互到机器人学习。** 我们将同一动作的裸手画面与戴手套画面配对，用于训练 EHI 预测器。随后，我们用该模型标注了 2,000 小时的第一视角视频，并在真实机器人灵巧手上评估使用这些标注进行预训练的迁移效果。

## 模型推理

正式版使用 **Joint + Pair（Pro-E E3，308,256 步）** 权重。推理入口 `touch-aoe-infer` 从第一视角 RGB 视频逐帧估计手部姿态、表面交互场、接触概率和相对触觉响应，并支持传入相机内参。

[安装依赖](README.md#install) · [运行推理](README.md#run-inference) · [输出格式](README.md#outputs)
