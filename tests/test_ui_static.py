"""Static UI integrity tests: zero external URLs, valid local assets, SVG icon coverage, and statusMeta completeness."""

from __future__ import annotations

import re
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
SVG_NS = "http://www.w3.org/2000/svg"


def _frontend_files() -> list[Path]:
    return sorted(
        p
        for p in FRONTEND_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in {".html", ".css", ".js", ".svg"}
    )


def test_no_external_urls_in_frontend():
    url_re = re.compile(r"https?://[^\s\"'<>)]+", re.IGNORECASE)
    for path in _frontend_files():
        text = path.read_text(encoding="utf-8")
        for match in url_re.finditer(text):
            url = match.group(0)
            if url == SVG_NS:
                continue
            if url.startswith(("http://localhost", "https://localhost", "http://127.0.0.1")):
                continue
            raise AssertionError(f"Forbidden external URL in {path.name}: {url}")


def test_referenced_static_assets_exist():
    ref_re = re.compile(r"""(?:href|src)=["'](/static/([^"'#?]+))""")
    for path in FRONTEND_DIR.glob("*.html"):
        text = path.read_text(encoding="utf-8")
        for match in ref_re.finditer(text):
            rel = match.group(2)
            assert (FRONTEND_DIR / rel).is_file(), f"Missing asset {rel} referenced in {path.name}"


def test_icons_svg_defines_all_used_symbols():
    icons_text = (FRONTEND_DIR / "icons.svg").read_text(encoding="utf-8")
    defined = set(re.findall(r'<symbol\s+id="([a-z0-9\-]+)"', icons_text))
    assert defined, "No SVG symbols found in icons.svg"

    used: set[str] = set()
    for path in _frontend_files():
        text = path.read_text(encoding="utf-8")
        used.update(re.findall(r"icons\.svg#([a-z0-9\-]+)", text))
        used.update(re.findall(r"""UI\.icon\(\s*["']([a-z0-9\-]+)["']""", text))
        used.update(re.findall(r"""iconName:\s*["']([a-z0-9\-]+)["']""", text))
        used.update(re.findall(r"""actionIcon:\s*["']([a-z0-9\-]+)["']""", text))

    # Also check statusMeta and banner icon maps inside ui.js
    ui_js = (FRONTEND_DIR / "ui.js").read_text(encoding="utf-8")
    for status_icon in re.findall(r"""icon:\s*["']([a-z0-9\-]+)["']""", ui_js):
        used.add(status_icon)
    for map_icon in ("info", "clock", "alert-triangle", "check-circle"):
        used.add(map_icon)

    missing = sorted(used - defined)
    assert not missing, f"Icons referenced in frontend but missing from icons.svg: {missing}"


def test_status_meta_covers_all_statuses_with_label_icon_tone():
    ui_js = (FRONTEND_DIR / "ui.js").read_text(encoding="utf-8")
    icons_text = (FRONTEND_DIR / "icons.svg").read_text(encoding="utf-8")
    defined_icons = set(re.findall(r'<symbol\s+id="([a-z0-9\-]+)"', icons_text))

    # Verify statusMeta handles all 4 backend statuses explicitly
    expected_statuses = {
        "awaiting_receiver": ("Awaiting receiver", "clock", "pending"),
        "receiver_confirmed": ("Receiver confirmed", "check-circle", "ok"),
        "discrepancy": ("Difference reported", "alert-triangle", "diff"),
        "voided": ("Voided", "info", "neutral"),
    }
    for _status, (label, icon_name, tone) in expected_statuses.items():
        assert f'label: "{label}"' in ui_js
        assert f'icon: "{icon_name}"' in ui_js
        assert f'tone: "{tone}"' in ui_js
        assert icon_name in defined_icons
