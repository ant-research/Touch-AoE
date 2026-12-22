"""Geometry and tactile decoders with the published EHI tensor layout."""

from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path

import torch
from torch import nn


class GeometryHead(nn.Module):
    def __init__(self, mano_root):
        super().__init__()
        from manotorch.manolayer import ManoLayer

        self.mano = nn.ModuleList(
            ManoLayer(
                rot_mode="axisang",
                side=side,
                use_pca=False,
                flat_hand_mean=True,
                mano_assets_root=str(mano_root),
            )
            for side in ("left", "right")
        )
        self.mano.requires_grad_(False)
        layout = json.loads(
            Path(__file__).with_name("resources").joinpath("anchors.json").read_text()
        )
        self.register_buffer(
            "anchor_faces", torch.tensor(layout["face_id"], dtype=torch.long)
        )
        self.register_buffer(
            "anchor_bary", torch.tensor(layout["barycentric"], dtype=torch.float32)
        )
        width = 256
        self.backbone = nn.Module()
        b = self.backbone
        b.patch_proj = nn.Sequential(nn.Linear(768, width), nn.LayerNorm(width))
        b.global_proj = nn.Sequential(nn.Linear(768, width), nn.LayerNorm(width))
        b.coord_proj = nn.Linear(2, width)
        b.view_embed = nn.Embedding(2, width)
        b.time_proj = nn.Linear(1, width)
        b.hand_embed = nn.Embedding(2, width)
        b.anchor_embed = nn.Embedding(21, width)
        layer = nn.TransformerDecoderLayer(
            width,
            8,
            4 * width,
            dropout=0.1,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        b.decoder = nn.TransformerDecoder(layer, 4, norm=nn.LayerNorm(width))
        b.register_buffer("mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1))
        b.register_buffer("std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1))

        def head(outputs, depth_index):
            module = nn.Sequential(
                nn.LayerNorm(width),
                nn.Linear(width, width),
                nn.GELU(),
                nn.Linear(width, outputs),
            )
            nn.init.normal_(module[-1].weight, std=0.001)
            nn.init.zeros_(module[-1].bias)
            with torch.no_grad():
                module[-1].bias[depth_index] = 0.6
            return module

        self.hand_head = head(61, 60)
        self.endpoint_head = head(3, 2)


def _touchanything_module(root, name):
    path = Path(root) / "src" / "models" / f"{name}.py"
    if not path.is_file():
        raise FileNotFoundError(f"TouchAnything source required at {path}")
    spec = spec_from_file_location(f"_touchanything_{name}", path)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _no_attention_weights(module, args, kwargs):
    return args, dict(kwargs, need_weights=False)


def tactile_head(root):
    temporal = _touchanything_module(root, "temporal_transformer").TemporalTransformer(
        768, 3, 8, 4.0, 0.1, 4
    )
    head = nn.Module()
    head.pose = _touchanything_module(root, "pose_encoder").TransformerPoseEncoder(
        num_joints=42,
        embed_dim=768,
        num_layers=2,
        num_heads=8,
        mlp_ratio=4.0,
        dropout=0.1,
        output_mode="per_joint",
    )
    head.fusion = _touchanything_module(root, "fusion").CrossAttentionFusion(
        embed_dim=768, num_heads=8, num_layers=2, mlp_ratio=4.0, dropout=0.1
    )
    head.joint_projection = nn.Linear(768, 256)
    head.vertex_queries = nn.Parameter(torch.randn(2, 778, 256) * 0.02)
    head.vertex_attention = nn.MultiheadAttention(256, 8, dropout=0.1, batch_first=True)
    head.vertex_norm = nn.LayerNorm(256)
    head.decoder = nn.Sequential(
        nn.Linear(256, 128), nn.GELU(), nn.Dropout(0.1), nn.Linear(128, 1)
    )
    head.contact_decoder = nn.Sequential(
        nn.Linear(256, 64), nn.GELU(), nn.Linear(64, 1)
    )
    nn.init.constant_(head.decoder[-1].bias, -0.2)
    nn.init.constant_(head.contact_decoder[-1].bias, -2.0)
    for module in list(head.modules()) + list(temporal.modules()):
        if isinstance(module, nn.MultiheadAttention):
            module.register_forward_pre_hook(_no_attention_weights, with_kwargs=True)
    return head, temporal
