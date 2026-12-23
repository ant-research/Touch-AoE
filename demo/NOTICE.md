# OakInk2 demo media

Source: [OakInk-v2 dataset](https://huggingface.co/datasets/kelvin34501/OakInk-v2) from [OakInk 2: A Dataset of Bimanual Hands-Object Manipulation in Complex Task Completion](https://oakink.net/v2/) (CVPR 2024), by Xinyu Zhan, Lixin Yang, Yifei Zhao, Kangrui Mao, Hanlin Xu, Zenan Lin, Kailin Li, and Cewu Lu.

The excerpt uses egocentric camera `104422070969` from sequence `scene_01__A008++seq__495b60ed26f7b9c5cd2e__2023-04-23-11-41-39`, source frame IDs 467 through 595 in increments of four. The source frames were resized to 512 × 288 and encoded as a 7.5 fps video. The camera JSON contains the source calibration rescaled to the demo video. The visualization resizes the clip for display and overlays Touch-AoE predictions.

The OakInk2 excerpt, its camera JSON, and the adapted GIF and MP4 are provided under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

# Open-AoE demo media

Source: [Open-AoE](https://github.com/ant-research/Open-AoE), recording `raw_291303_seg_2`, frames 56 through 594 in steps of two. The 18-second excerpt corresponds to the first Open-AoE row in the Touch-AoE project gallery (`long-aoe-40`). The demo uses the original RGB frames resized from 1920 × 1080 to 512 × 288 at 15 fps.

The [camera metadata](https://huggingface.co/datasets/inclusionAI/OpenAoE-2000h/blob/82dfe37fec2931901a6e4cd1ad2624a9a0b16182/raw_291303_seg_2/video_info.json) reports zero distortion. For each axis we scaled the focal length by `s = 512/1920 = 288/1080` and mapped the principal point to `(c + 0.5) * s - 0.5` to preserve pixel centers. Use [open-aoe-camera.json](open-aoe-camera.json) with the bundled video.

# Reproducing the previews

Both MP4s were rendered directly from the bundled RGB clips with the [README commands](../README.md#predict-from-video), MANO v1.2 and FeelFormer-Base (update 308256). The SHA-256 of `weights/model.pt` is `e2f26fab9aaca8458e6abbfbc8abdcca509291cfa69374d8a63ac16fa88f6ac1`. The reference run used PyTorch 2.7.1, CUDA 12.6, PyAV 14.2.0, Pillow 12.3.0 and NumPy 1.23.5.

To recreate the 4.4-second README previews from the full videos, run these commands from the repository root with FFmpeg installed.

```bash
for clip in oakink2 open-aoe; do
  start=0
  if [ "$clip" = open-aoe ]; then start=2; fi
  ffmpeg -y -ss "$start" -i "outputs/$clip-predictions.mp4" -t 4.4 \
    -filter_complex 'fps=15/2,scale=1280:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=3' \
    "outputs/$clip-predictions.gif"
done
```
