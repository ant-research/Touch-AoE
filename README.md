# Touch-AoE

<h2 align="center">
  Touch-AoE: Joint Tactile and Geometric Modeling<br>of Egocentric Hand Manipulation
</h2>

<p align="center">
  English | <a href="README_zh.md">简体中文</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/arXiv-Coming%20soon-b31b1b.svg" alt="arXiv coming soon">
  <img src="https://img.shields.io/badge/Project%20Page-Coming%20soon-1677FF.svg" alt="Project page coming soon">
  <a href="https://huggingface.co/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/Hugging%20Face-Dataset-FFD21E.svg" alt="Touch-AoE on Hugging Face"></a>
  <a href="https://www.modelscope.cn/datasets/inclusionAI/Touch-AoE"><img src="https://img.shields.io/badge/ModelScope-Dataset-624AFF.svg" alt="Touch-AoE on ModelScope"></a>
</p>

Touch-AoE models how hands approach, touch, and manipulate objects in first-person video. Given RGB video and camera intrinsics, the **Ego Hand Interface (EHI)** predictor estimates hand pose, a surface interaction field (SIF), contact, and relative tactile response on a shared hand mesh.

<p align="center">
  <img src="docs/fig1-touch-aoe-overview.png" width="100%" alt="Touch-AoE combines geometry and tactile measurements, pairs bare and gloved views, and uses EHI predictions to annotate human video for robot learning.">
</p>

**Figure 1. From measured interactions to robot learning.** We pair bare-hand and gloved views of the same action to train the EHI predictor. We then use it to annotate 2,000 hours of egocentric video and evaluate how pretraining on these annotations transfers to a real dexterous robot hand.

## Inference

We will add the EHI predictor inference code to this repository in a future update.
