from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


APP_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "WFV3BackgroundRemover"
PY_TAG = f"py{sys.version_info.major}{sys.version_info.minor}"
DEPS_DIR = APP_DIR / f"pydeps_bgremover_v1_{PY_TAG}"
MODEL_DIR = APP_DIR / "models"


def emit(payload: dict, code: int = 0) -> int:
    print(json.dumps(payload, ensure_ascii=False), flush=True)
    return code


def add_dependency_path() -> None:
    APP_DIR.mkdir(parents=True, exist_ok=True)
    DEPS_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("U2NET_HOME", str(MODEL_DIR))
    if str(DEPS_DIR) not in sys.path:
        sys.path.insert(0, str(DEPS_DIR))


def runtime_ready() -> bool:
    add_dependency_path()
    try:
        import onnxruntime  # noqa: F401
        import rembg  # noqa: F401
        from PIL import Image  # noqa: F401
        return True
    except Exception:
        return False


def install_deps() -> dict:
    add_dependency_path()
    if runtime_ready():
        return {
            "ok": True,
            "message": "Auto BG Remover dependencies are ready.",
            "deps": str(DEPS_DIR),
            "modelDir": str(MODEL_DIR),
            "python": sys.version.split()[0],
        }

    if DEPS_DIR.exists():
        shutil.rmtree(DEPS_DIR)
    DEPS_DIR.mkdir(parents=True, exist_ok=True)

    subprocess.check_call(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--target",
            str(DEPS_DIR),
            "rembg[cpu]>=2.0.65,<3",
            "Pillow>=10,<12",
        ]
    )

    if not runtime_ready():
        raise RuntimeError("Auto BG Remover dependencies installed, but could not be imported.")

    return {
        "ok": True,
        "message": "Auto BG Remover dependencies are ready.",
        "deps": str(DEPS_DIR),
        "modelDir": str(MODEL_DIR),
        "python": sys.version.split()[0],
    }


def import_runtime():
    if not runtime_ready():
        install_deps()

    from PIL import Image, ImageOps
    from rembg import new_session, remove

    return Image, ImageOps, new_session, remove


def self_test(model: str) -> dict:
    Image, _ImageOps, new_session, _remove = import_runtime()
    session = new_session(model)
    return {
        "ok": True,
        "message": "Auto BG Remover runtime is ready.",
        "model": model,
        "session": session.__class__.__name__,
        "pillow": getattr(Image, "__version__", "unknown"),
        "deps": str(DEPS_DIR),
        "modelDir": str(MODEL_DIR),
        "python": sys.version.split()[0],
    }


def warmup(model: str, output_path: Path | None) -> dict:
    Image, _ImageOps, new_session, remove = import_runtime()
    session = new_session(model)
    image = Image.new("RGB", (96, 96), (245, 245, 245))
    for x in range(26, 70):
        for y in range(18, 78):
            image.putpixel((x, y), (20, 140, 230))
    result = remove(image, session=session, post_process_mask=True)
    if output_path is None:
        output_path = Path(tempfile.gettempdir()) / "wfv3_bg_remover_warmup.png"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    result.save(output_path)
    return {
        "ok": True,
        "message": "Auto BG Remover model is downloaded and ready.",
        "model": model,
        "output": str(output_path),
        "width": result.width,
        "height": result.height,
        "deps": str(DEPS_DIR),
        "modelDir": str(MODEL_DIR),
    }


def remove_background(args: argparse.Namespace) -> dict:
    Image, ImageOps, new_session, remove = import_runtime()

    input_path = Path(args.input)
    output_path = Path(args.output)
    if not input_path.exists():
        raise RuntimeError(f"Input image does not exist: {input_path}")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    session = new_session(args.model)

    with Image.open(input_path) as opened:
        image = ImageOps.exif_transpose(opened).convert("RGBA")
        result = remove(
            image,
            session=session,
            alpha_matting=args.alpha_matting,
            alpha_matting_foreground_threshold=args.alpha_matting_foreground_threshold,
            alpha_matting_background_threshold=args.alpha_matting_background_threshold,
            alpha_matting_erode_size=args.alpha_matting_erode_size,
            post_process_mask=args.post_process,
        )
        result.save(output_path)

    return {
        "ok": True,
        "message": "Background removed.",
        "model": args.model,
        "input": str(input_path),
        "output": str(output_path),
        "width": result.width,
        "height": result.height,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="WF V3 offline background remover helper.")
    parser.add_argument("--input", help="Input image path.")
    parser.add_argument("--output", help="Output PNG path.")
    parser.add_argument("--model", default="isnet-general-use", help="rembg model name.")
    parser.add_argument("--alpha-matting", action="store_true", help="Use alpha matting for soft edges.")
    parser.add_argument("--post-process", action="store_true", help="Clean the generated mask.")
    parser.add_argument("--alpha-matting-foreground-threshold", type=int, default=240)
    parser.add_argument("--alpha-matting-background-threshold", type=int, default=10)
    parser.add_argument("--alpha-matting-erode-size", type=int, default=10)
    parser.add_argument("--install-deps", action="store_true", help="Download/install local Python dependencies.")
    parser.add_argument("--self-test", action="store_true", help="Check that the runtime and model can load.")
    parser.add_argument("--warmup", action="store_true", help="Download/load the model with a small test image.")
    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()

    try:
        if args.install_deps:
            return emit(install_deps())
        if args.self_test:
            return emit(self_test(args.model))
        if args.warmup:
            output = Path(args.output) if args.output else None
            return emit(warmup(args.model, output))
        if not args.input or not args.output:
            raise RuntimeError("--input and --output are required unless --install-deps, --self-test, or --warmup is used.")
        return emit(remove_background(args))
    except Exception as exc:
        return emit({"ok": False, "message": str(exc)}, 1)


if __name__ == "__main__":
    raise SystemExit(main())
