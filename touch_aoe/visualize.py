"""Render calibrated Touch-AoE predictions as a side-by-side animated GIF."""

import argparse
from pathlib import Path

import av
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .infer import read_camera

_SURFACE_KEYS = {"response": "intensity", "contact": "contact"}
_RAMP = np.array([[87, 73, 151], [231, 93, 74], [255, 216, 116]])
_HAND_COLORS = ((87, 213, 237), (183, 233, 146))


def project(points, camera):
    pixels = points @ camera.T
    valid = np.isfinite(pixels).all(axis=-1) & (pixels[..., 2] > 1e-6)
    xy = pixels[..., :2] / np.where(valid, pixels[..., 2], 1)[..., None]
    return xy, valid


def in_frame(xy, valid, image):
    return valid & ((xy >= 0) & (xy < image.size)).all(axis=-1)


def draw_geometry(image, camera, joints, anchors, endpoints):
    draw = ImageDraw.Draw(image, "RGBA")
    joint_xy, joint_valid = project(joints, camera)
    anchor_xy, anchor_valid = project(anchors, camera)
    end_xy, end_valid = project(endpoints, camera)
    visible_joints = in_frame(joint_xy, joint_valid, image)
    visible_vectors = in_frame(anchor_xy, anchor_valid, image) & in_frame(
        end_xy, end_valid, image
    )
    for side, color in enumerate(_HAND_COLORS):
        for start, end in zip(
            anchor_xy[side, visible_vectors[side]], end_xy[side, visible_vectors[side]]
        ):
            draw.line((*start, *end), fill=(*color, 150), width=1)
            x, y = end
            draw.ellipse((x - 1, y - 1, x + 1, y + 1), fill=(*color, 170))
        for x, y in joint_xy[side, visible_joints[side]]:
            draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=color, outline=(22, 30, 43))


def draw_surface(image, camera, vertices, scores, maximum):
    points = vertices.reshape(-1, 3)
    xy, valid = project(points, camera)
    flat = scores.ravel()
    visible = in_frame(xy, valid, image) & np.isfinite(flat)
    xy = xy[visible]
    depth = points[visible, 2]
    values = np.clip(flat[visible] / maximum, 0, 1)
    colors = np.stack(
        [np.interp(values, (0, 0.5, 1), channel) for channel in _RAMP.T], axis=1
    ).astype(int)
    draw = ImageDraw.Draw(image, "RGBA")
    # Draw nearer samples last when projected vertices overlap.
    for index in np.argsort(depth)[::-1]:
        x, y = xy[index]
        alpha = int(50 + 190 * values[index])
        draw.ellipse((x - 2, y - 2, x + 2, y + 2), fill=(*colors[index], alpha))


def preview_frame(rgb, camera, values, surface, maximum, font):
    geometry = rgb.copy()
    heatmap = rgb.copy()
    draw_geometry(
        geometry, camera, values["joints"], values["anchors"], values["endpoints"]
    )
    draw_surface(
        heatmap, camera, values["vertices"], values[_SURFACE_KEYS[surface]], maximum
    )
    width, height = rgb.size
    title_height, footer_height, gap = 27, 27, 4
    canvas = Image.new(
        "RGB", (width * 3 + gap * 2, height + title_height + footer_height), "#172131"
    )
    draw = ImageDraw.Draw(canvas)
    title = (
        "Relative tactile response" if surface == "response" else "Contact probability"
    )
    for column, (name, panel) in enumerate(
        zip(("Input RGB", "Hand joints + SIF", title), (rgb, geometry, heatmap))
    ):
        x = column * (width + gap)
        draw.text((x + 9, 6), name, font=font, fill="#f4f7fb")
        canvas.paste(panel, (x, title_height))
    legend_y = title_height + height + 6
    draw.text((9, legend_y), "Touch-AoE | FeelFormer-Base", font=font, fill="#d7e1ef")
    draw.text((width + gap + 9, legend_y), "Left hand", font=font, fill=_HAND_COLORS[0])
    draw.text(
        (width + gap + 85, legend_y), "Right hand", font=font, fill=_HAND_COLORS[1]
    )
    x = 2 * (width + gap) + 9
    for offset in range(76):
        color = tuple(int(np.interp(offset / 75, (0, 0.5, 1), c)) for c in _RAMP.T)
        draw.line(
            (x + 19 + offset, legend_y + 4, x + 19 + offset, legend_y + 13), fill=color
        )
    draw.text((x, legend_y), "0", font=font, fill="#d7e1ef")
    draw.text((x + 101, legend_y), f"{maximum:g}", font=font, fill="#d7e1ef")
    return canvas


def render(
    video,
    predictions,
    camera,
    output,
    *,
    width=384,
    surface="response",
    response_max=1.0,
):
    """Project a prediction archive onto the source video with its pixel-space K."""
    if not np.isfinite(response_max) or response_max <= 0:
        raise ValueError("Response color scale must be finite and positive")
    maximum = response_max if surface == "response" else 1.0
    shapes = {
        "vertices": (2, 778, 3),
        "joints": (2, 21, 3),
        "anchors": (2, 21, 3),
        "endpoints": (2, 21, 3),
        _SURFACE_KEYS[surface]: (2, 778),
    }
    with np.load(predictions) as archive:
        indices, times = archive["frame_indices"], archive["timestamps"]
        count = len(indices)
        values = {name: archive[name] for name in shapes}
    if (
        not count
        or not np.array_equal(indices, np.arange(count))
        or times.shape != (count,)
    ):
        raise ValueError("Expected one prediction per frame in decode order")
    for name, shape in shapes.items():
        if values[name].shape != (count, *shape):
            raise ValueError(f"Unexpected prediction shape for {name}")

    font = ImageFont.load_default(size=13)
    frames = []
    with av.open(str(video)) as container:
        fps = float(container.streams.video[0].average_rate or 30)
        for index, frame in enumerate(container.decode(video=0)):
            if index >= count:
                raise ValueError("The video contains more frames than the predictions")
            height = max(1, round(frame.height * width / frame.width))
            image = frame.to_image().resize((width, height), Image.Resampling.LANCZOS)
            scaled = np.diag((width / frame.width, height / frame.height, 1)) @ camera
            row = {key: value[index] for key, value in values.items()}
            frames.append(preview_frame(image, scaled, row, surface, maximum, font))
    if len(frames) != count:
        raise ValueError("The prediction archive contains more frames than the video")
    time_ms = np.diff(times) * 1000
    nominal_ms = 1000 / fps
    durations = np.r_[
        np.where(np.isfinite(time_ms) & (time_ms > 0), time_ms, nominal_ms), nominal_ms
    ]
    durations = np.maximum(
        10, np.diff(np.r_[0, (durations.cumsum() / 10).round()]) * 10
    )
    output.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        output,
        save_all=True,
        append_images=frames[1:],
        duration=durations.astype(int).tolist(),
        loop=0,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--predictions", required=True, type=Path)
    parser.add_argument("--camera", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--surface", choices=tuple(_SURFACE_KEYS), default="response")
    parser.add_argument(
        "--response-max",
        type=float,
        default=1.0,
        help="Upper value of the response color scale",
    )
    parser.add_argument(
        "--width", default=384, type=int, help="Width of each panel in pixels"
    )
    args = parser.parse_args()
    if args.width < 192 or args.output.suffix.lower() != ".gif":
        parser.error("Expected a .gif output and a panel width of at least 192 pixels")
    render(
        args.video,
        args.predictions,
        read_camera(args.camera),
        args.output,
        width=args.width,
        surface=args.surface,
        response_max=args.response_max,
    )
    print(f"Wrote {args.output}")


if __name__ == "__main__":
    main()
