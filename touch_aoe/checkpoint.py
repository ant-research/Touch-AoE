"""Load tensor-only releases and the full-state Joint + Pair checkpoint."""

from importlib import import_module

import numpy as np
import torch

MODEL_SCHEMA = "ehi.joint-contact-event.model.v1"
FULL_STATE_SCHEMA = "ehi.joint-contact-event.full-state.v1"


def read_model_state(path):
    """Read model weights without executing general pickle objects."""
    # The original training checkpoint stores NumPy's uint32 RNG state.
    # This local allowlist also handles the namespace used by NumPy 1.x.
    reconstruct = import_module("numpy.core.multiarray")._reconstruct
    numpy_rng = [
        (reconstruct, "numpy.core.multiarray._reconstruct"),
        np.ndarray,
        np.dtype,
        type(np.dtype(np.uint32)),
    ]
    with torch.serialization.safe_globals(numpy_rng):
        payload = torch.load(path, map_location="cpu", mmap=True, weights_only=True)
    if not isinstance(payload, dict):
        raise ValueError("Expected a Touch-AoE Joint + Pair checkpoint")
    # Dataset releases wrap the same model state alongside its config.
    if payload.get("schema") == FULL_STATE_SCHEMA or set(payload) == {
        "model",
        "config",
    }:
        payload = payload.get("model")
    if not isinstance(payload, dict) or payload.get("schema") != MODEL_SCHEMA:
        raise ValueError("Expected a Touch-AoE Joint + Pair model state")
    return payload
