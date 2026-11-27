"""WCAG 2.1 contrast verification for all --pb-* CSS design tokens."""

from __future__ import annotations

import re
from pathlib import Path

STYLE_CSS = Path(__file__).resolve().parent.parent / "frontend" / "style.css"


def _parse_tokens() -> dict[str, str]:
    text = STYLE_CSS.read_text(encoding="utf-8")
    return dict(re.findall(r"(--pb-[a-z0-9\-]+)\s*:\s*(#[0-9A-Fa-f]{6})\s*;", text))


def _relative_luminance(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    rgb = [int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def _contrast_ratio(fg: str, bg: str) -> float:
    l1 = _relative_luminance(fg)
    l2 = _relative_luminance(bg)
    return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)


def test_design_token_wcag_contrast_ratios():
    tokens = _parse_tokens()

    text_pairs = [
        ("--pb-ink", "--pb-canvas"),
        ("--pb-ink", "--pb-surface"),
        ("--pb-ink-2", "--pb-surface"),
        ("--pb-ink-3", "--pb-surface"),
        ("--pb-ink-3", "--pb-canvas"),
        ("--pb-on-brand", "--pb-brand"),
        ("--pb-brand", "--pb-brand-tint"),
        ("--pb-pending-fg", "--pb-pending-bg"),
        ("--pb-ok-fg", "--pb-ok-bg"),
        ("--pb-diff-fg", "--pb-diff-bg"),
        ("--pb-neutral-fg", "--pb-neutral-bg"),
    ]
    ui_pairs = [
        ("--pb-brand", "--pb-surface"),
        ("--pb-input-border", "--pb-surface"),
        ("--pb-focus", "--pb-surface"),
    ]

    for fg_key, bg_key in text_pairs:
        ratio = _contrast_ratio(tokens[fg_key], tokens[bg_key])
        assert ratio >= 4.5, f"{fg_key} on {bg_key} contrast {ratio:.2f}:1 < 4.5:1"

    for fg_key, bg_key in ui_pairs:
        ratio = _contrast_ratio(tokens[fg_key], tokens[bg_key])
        assert ratio >= 3.0, f"{fg_key} on {bg_key} UI contrast {ratio:.2f}:1 < 3.0:1"
