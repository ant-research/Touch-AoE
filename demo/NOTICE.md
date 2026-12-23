# OakInk2 demo media

Source: [OakInk-v2 dataset](https://huggingface.co/datasets/kelvin34501/OakInk-v2) from [OakInk 2: A Dataset of Bimanual Hands-Object Manipulation in Complex Task Completion](https://oakink.net/v2/) (CVPR 2024), by Xinyu Zhan, Lixin Yang, Yifei Zhao, Kangrui Mao, Hanlin Xu, Zenan Lin, Kailin Li, and Cewu Lu.

The excerpt uses egocentric camera `104422070969` from sequence `scene_01__A008++seq__495b60ed26f7b9c5cd2e__2023-04-23-11-41-39`, source frame IDs 467 through 595 in increments of four. The source frames were resized to 512 × 288 and encoded as a 7.5 fps video. The camera JSON contains the source calibration rescaled to the demo video. The visualization resizes the clip for display and overlays Touch-AoE predictions.

The OakInk2 excerpt, its camera JSON, and the adapted GIF and MP4 are provided under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

# Open-AoE demo media

Source: [Open-AoE](https://github.com/ant-research/Open-AoE), recording `raw_291303_seg_2`, frames 56 through 594 in steps of two. The 18-second excerpt corresponds to the first Open-AoE row in the Touch-AoE project gallery (`long-aoe-40`). The RGB clip and prediction video use the synchronized 384 × 216 tiles at 15 fps. The GIF previews 4.4 seconds starting at 2 seconds.

The prediction video preserves the gallery outputs. Running inference on the re-encoded RGB excerpt without calibration can produce different results.
