"""Geometry and tactile decoders with the published EHI tensor layout."""

import json
import math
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


def _feed_forward(width):
    return nn.Sequential(
        nn.Linear(width, 4 * width),
        nn.GELU(),
        nn.Dropout(0.1),
        nn.Linear(4 * width, width),
        nn.Dropout(0.1),
    )


class TemporalLayer(nn.Module):
    def __init__(self, width):
        super().__init__()
        self.temporal_attn = nn.MultiheadAttention(width, 8, batch_first=True)
        self.temporal_norm = nn.LayerNorm(width)
        self.spatial_attn = nn.MultiheadAttention(width, 8, batch_first=True)
        self.spatial_norm = nn.LayerNorm(width)
        self.mlp = _feed_forward(width)
        self.mlp_norm = nn.LayerNorm(width)


class TemporalWeights(nn.Module):
    """Parameters for the masked temporal core, with released checkpoint keys."""

    def __init__(self, width):
        super().__init__()
        self.input_proj = nn.Linear(width, width)
        self.layers = nn.ModuleList(TemporalLayer(width) for _ in range(3))
        self.norm = nn.LayerNorm(width)
        frequency = torch.exp(
            -math.log(10000) * torch.arange(width // 2) / (width // 2)
        )
        phase = torch.outer(torch.arange(4, dtype=frequency.dtype), frequency)
        encoding = torch.stack((phase.sin(), phase.cos()), dim=-1).flatten(1)
        self.temporal_pos_encoding = nn.Module()
        self.temporal_pos_encoding.register_buffer("pe", encoding[None])


class QueryBlock(nn.TransformerEncoderLayer):
    """Pre-normalized self-attention on the hand's joint slots."""

    def forward(self, slots):
        normalized = self.norm1(slots)
        attended, _ = self.self_attn(
            normalized, normalized, normalized, need_weights=False
        )
        slots = slots + self.dropout1(attended)
        hidden = self.activation(self.linear1(self.norm2(slots)))
        return slots + self.dropout2(self.linear2(self.dropout(hidden)))


class HandQueries(nn.Module):
    def __init__(self, width):
        super().__init__()
        self.register_buffer("pose_offset", torch.tensor([0.0, 0.0, 50.0]))
        self.register_buffer("pose_scale", torch.tensor([5.0, 5.0, 50.0]))
        self.joint_embed = nn.Sequential(
            nn.Linear(3, width // 2), nn.GELU(), nn.Linear(width // 2, width)
        )
        self.joint_pos_embed = nn.Parameter(torch.randn(1, 42, width) * 0.02)
        self.transformer = nn.Module()
        self.transformer.layers = nn.ModuleList(
            QueryBlock(
                width,
                8,
                4 * width,
                activation="gelu",
                batch_first=True,
                norm_first=True,
            )
            for _ in range(2)
        )
        self.norm = nn.LayerNorm(width)

    def forward(self, batch_size):
        # The checkpoint uses fixed query slots for monocular inference.
        origin = (-self.pose_offset / self.pose_scale).expand(batch_size, 42, 3)
        slots = self.joint_embed(origin) + self.joint_pos_embed
        for layer in self.transformer.layers:
            slots = layer(slots)
        return self.norm(slots)


class ImageConditionedLayer(nn.Module):
    def __init__(self, width):
        super().__init__()
        self.cross_norm = nn.LayerNorm(width)
        self.cross_attn = nn.MultiheadAttention(width, 8, batch_first=True)
        self.self_norm = nn.LayerNorm(width)
        self.self_attn = nn.MultiheadAttention(width, 8, batch_first=True)
        self.ffn_norm = nn.LayerNorm(width)
        self.ffn = _feed_forward(width)

    def forward(self, slots, image):
        update = self.cross_attn(
            self.cross_norm(slots), image, image, need_weights=False
        )[0]
        slots = slots + update
        normalized = self.self_norm(slots)
        slots = (
            slots
            + self.self_attn(normalized, normalized, normalized, need_weights=False)[0]
        )
        return slots + self.ffn(self.ffn_norm(slots))


class ImageConditionedQueries(nn.Module):
    def __init__(self, width):
        super().__init__()
        self.layers = nn.ModuleList(ImageConditionedLayer(width) for _ in range(2))
        self.norm = nn.LayerNorm(width)

    def forward(self, image, slots):
        for layer in self.layers:
            slots = layer(slots, image)
        return self.norm(slots)


def tactile_head():
    temporal = TemporalWeights(768)
    head = nn.Module()
    head.pose = HandQueries(768)
    head.fusion = ImageConditionedQueries(768)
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
    return head, temporal
