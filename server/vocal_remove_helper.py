import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path


CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0


def emit_status(message):
    print(json.dumps({"status": message}), flush=True)


def emit_result(ok, message, data=None):
    print(json.dumps({"ok": bool(ok), "message": message, "data": data or {}}), flush=True)


def public_status(text):
    text = str(text or "").strip()
    if not text:
        return ""
    lower = text.lower()
    percent_match = re.search(r"(\d{1,3})%", text)
    if "downloading:" in lower or "download" in lower:
        return "Downloading Vocal Remover AI model" + (("... " + percent_match.group(1) + "%") if percent_match else "...")
    if "%|" in text or "seconds/s" in lower:
        return "Processing audio" + (("... " + percent_match.group(1) + "%") if percent_match else "...")
    if "selected model" in lower or "separated tracks" in lower or "separating track" in lower:
        return "Processing audio..."
    text = re.sub(r"https?://\S+", "local cache", text)
    text = text.replace("Demucs", "Vocal Remover AI").replace("demucs", "vocal remover")
    return text[:180]


def run(command, **kwargs):
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    kwargs.setdefault("text", True)
    kwargs.setdefault("capture_output", True)
    proc = subprocess.run(command, **kwargs)
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(detail or ("Command failed: " + " ".join(map(str, command))))
    return proc


def run_stream(command, env=None):
    kwargs = {
        "stdout": subprocess.PIPE,
        "stderr": subprocess.STDOUT,
        "text": True,
        "env": env,
    }
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    proc = subprocess.Popen(command, **kwargs)
    output = []
    assert proc.stdout is not None
    for line in proc.stdout:
        text = line.strip()
        output.append(line)
        status = public_status(text)
        if status:
            emit_status(status)
    code = proc.wait()
    if code != 0:
        raise RuntimeError("".join(output)[-4000:] or "AI vocal separation failed.")


def ensure_package(import_name, package_name, deps_dir, extra_pip_args=None):
    deps_dir.mkdir(parents=True, exist_ok=True)
    if str(deps_dir) not in sys.path:
        sys.path.insert(0, str(deps_dir))
    try:
        __import__(import_name)
        return
    except Exception:
        pass

    display_name = "Vocal Remover AI" if "demucs" in package_name.lower() else package_name
    display_name = "local audio tools" if "imageio-ffmpeg" in package_name.lower() else display_name
    emit_status("Installing " + display_name + " into local cache...")
    run(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "--no-warn-script-location",
            "--target",
            str(deps_dir),
        ]
        + (extra_pip_args or [])
        + [package_name]
    )
    if str(deps_dir) not in sys.path:
        sys.path.insert(0, str(deps_dir))
    __import__(import_name)


def ensure_torchcodec(deps_dir, force=False):
    if str(deps_dir) not in sys.path:
        sys.path.insert(0, str(deps_dir))
    if not force:
        try:
            import torchcodec  # noqa: F401
            return True
        except Exception:
            pass

    emit_status("Installing TorchCodec for Demucs audio export...")
    try:
        ensure_package("torchcodec", "torchcodec", deps_dir, ["--no-deps"])
        return True
    except Exception as error:
        emit_status("TorchCodec install failed: " + str(error)[:160])
        return False


def ffmpeg_path(deps_dir):
    ensure_package("imageio_ffmpeg", "imageio-ffmpeg>=0.5.1", deps_dir)
    import imageio_ffmpeg

    exe = imageio_ffmpeg.get_ffmpeg_exe()
    if exe and Path(exe).exists():
        return exe
    found = shutil.which("ffmpeg")
    if found:
        return found
    raise RuntimeError("ffmpeg was not found.")


def extract_audio(input_path, output_path, deps_dir):
    emit_status("Extracting audio...")
    run(
        [
            ffmpeg_path(deps_dir),
            "-hide_banner",
            "-y",
            "-i",
            str(input_path),
            "-vn",
            "-ac",
            "2",
            "-ar",
            "44100",
            str(output_path),
        ]
    )


def fast_center_cancel(input_path, instrumental_path, vocals_path, deps_dir):
    ffmpeg = ffmpeg_path(deps_dir)
    emit_status("Running fast center-channel vocal removal...")
    try:
        run(
            [
                ffmpeg,
                "-hide_banner",
                "-y",
                "-i",
                str(input_path),
                "-vn",
                "-filter_complex",
                "pan=stereo|c0=c0-c1|c1=c1-c0,volume=1.4",
                "-ar",
                "44100",
                str(instrumental_path),
            ]
        )
    except Exception:
        emit_status("Fast stereo removal failed; extracting audio instead...")
        extract_audio(input_path, instrumental_path, deps_dir)

    try:
        run(
            [
                ffmpeg,
                "-hide_banner",
                "-y",
                "-i",
                str(input_path),
                "-vn",
                "-filter_complex",
                "pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1",
                "-ar",
                "44100",
                str(vocals_path),
            ]
        )
    except Exception:
        shutil.copy2(instrumental_path, vocals_path)


def demucs_env(deps_dir):
    env = os.environ.copy()
    old = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = str(deps_dir) + (os.pathsep + old if old else "")
    cache_root = deps_dir.parent / "vocal-model-cache"
    torch_home = cache_root / "torch"
    xdg_cache = cache_root / "xdg"
    torch_home.mkdir(parents=True, exist_ok=True)
    xdg_cache.mkdir(parents=True, exist_ok=True)
    env["TORCH_HOME"] = str(torch_home)
    env["XDG_CACHE_HOME"] = str(xdg_cache)
    return env


def find_demucs_file(root, name):
    matches = list(root.glob("**/" + name))
    if not matches:
        raise RuntimeError("Demucs did not create " + name + ".")
    matches.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return matches[0]


def find_demucs_stem(root, stem):
    for ext in ("wav", "mp3", "flac"):
        matches = list(root.glob("**/" + stem + "." + ext))
        if matches:
            matches.sort(key=lambda p: p.stat().st_mtime, reverse=True)
            return matches[0]
    raise RuntimeError("Demucs did not create " + stem + ".")


def convert_to_wav(input_path, output_path, deps_dir):
    if input_path.suffix.lower() == ".wav":
        shutil.copy2(input_path, output_path)
        return
    run(
        [
            ffmpeg_path(deps_dir),
            "-hide_banner",
            "-y",
            "-i",
            str(input_path),
            "-ac",
            "2",
            "-ar",
            "44100",
            str(output_path),
        ]
    )


def read_audio_with_ffmpeg(input_path, samplerate, channels, deps_dir):
    import numpy as np
    import torch

    emit_status("Reading audio with bundled ffmpeg...")
    command = [
        ffmpeg_path(deps_dir),
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(input_path),
        "-vn",
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "-ac",
        str(channels),
        "-ar",
        str(samplerate),
        "pipe:1",
    ]
    kwargs = {"stdout": subprocess.PIPE, "stderr": subprocess.PIPE}
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    proc = subprocess.run(command, **kwargs)
    if proc.returncode != 0:
        raise RuntimeError((proc.stderr or b"").decode("utf-8", "ignore") or "ffmpeg could not read the audio.")
    audio = np.frombuffer(proc.stdout, dtype=np.float32)
    frame_count = len(audio) // channels
    if frame_count <= 0:
        raise RuntimeError("No audio samples were decoded from the selected file.")
    audio = audio[: frame_count * channels].reshape(frame_count, channels).T.copy()
    return torch.from_numpy(audio)


def save_wav_with_ffmpeg(wav, output_path, samplerate, deps_dir):
    import numpy as np

    wav = wav.detach().cpu().clamp(-1, 1)
    channels = int(wav.shape[0])
    audio = wav.t().contiguous().numpy().astype(np.float32).tobytes()
    command = [
        ffmpeg_path(deps_dir),
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "-ar",
        str(samplerate),
        "-ac",
        str(channels),
        "-i",
        "pipe:0",
        "-acodec",
        "pcm_s16le",
        str(output_path),
    ]
    kwargs = {"input": audio, "stdout": subprocess.PIPE, "stderr": subprocess.PIPE}
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    proc = subprocess.run(command, **kwargs)
    if proc.returncode != 0:
        raise RuntimeError((proc.stderr or b"").decode("utf-8", "ignore") or "ffmpeg could not save WAV audio.")


def high_quality_demucs(input_path, output_dir, instrumental_path, vocals_path, deps_dir):
    ensure_package("demucs", "demucs>=4.0.1", deps_dir)
    import torch
    from demucs.apply import apply_model
    from demucs.pretrained import get_model

    emit_status("Loading cached Vocal Remover AI model...")
    model = get_model("htdemucs")
    model.cpu()
    model.eval()

    wav = read_audio_with_ffmpeg(input_path, model.samplerate, model.audio_channels, deps_dir)
    emit_status("Running High Quality AI separation. This can take minutes on CPU...")
    with torch.no_grad():
        ref = wav.mean(0)
        wav = wav - ref.mean()
        std = ref.std()
        if float(std) < 1e-8:
            std = torch.tensor(1.0)
        wav = wav / std
        sources = apply_model(
            model,
            wav[None],
            device="cpu",
            shifts=1,
            split=True,
            overlap=0.25,
            progress=True,
            num_workers=0,
        )[0]
        sources = sources * std
        sources = sources + ref.mean()

    names = list(model.sources)
    if "vocals" not in names:
        raise RuntimeError("The Vocal Remover AI model did not expose a vocals stem.")
    vocal_index = names.index("vocals")
    vocal_audio = sources[vocal_index]
    instrumental_audio = torch.zeros_like(vocal_audio)
    for index, source in enumerate(sources):
        if index != vocal_index:
            instrumental_audio = instrumental_audio + source

    emit_status("Saving AE-ready WAV files...")
    save_wav_with_ffmpeg(instrumental_audio, instrumental_path, model.samplerate, deps_dir)
    save_wav_with_ffmpeg(vocal_audio, vocals_path, model.samplerate, deps_dir)


def warmup_cache(mode, deps_dir):
    emit_status("Reading Vocal Remover local cache...")
    ffmpeg_path(deps_dir)
    if mode == "high":
        ensure_package("demucs", "demucs>=4.0.1", deps_dir)
        emit_status("Reading Vocal Remover AI model cache...")
        run_stream(
            [
                sys.executable,
                "-c",
                "import sys; from demucs.pretrained import get_model; get_model('htdemucs'); print('Vocal AI model cached.', flush=True)",
            ],
            env=demucs_env(deps_dir),
        )
    emit_result(
        True,
        "Vocal remover cache ready.",
        {"mode": "High Quality AI" if mode == "high" else "Fast Preview"},
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input")
    parser.add_argument("--output-dir")
    parser.add_argument("--mode", choices=["fast", "high"], default="high")
    parser.add_argument("--deps-dir", required=True)
    parser.add_argument("--warmup", action="store_true")
    args = parser.parse_args()

    deps_dir = Path(args.deps_dir)
    if args.warmup:
        warmup_cache(args.mode, deps_dir)
        return

    if not args.input or not args.output_dir:
        raise ValueError("Vocal remover needs --input and --output-dir.")

    input_path = Path(args.input)
    output_dir = Path(args.output_dir)
    if not input_path.exists():
        raise FileNotFoundError("Input file was not found: " + str(input_path))
    output_dir.mkdir(parents=True, exist_ok=True)

    instrumental_path = output_dir / "instrumental.wav"
    vocals_path = output_dir / "vocals.wav"

    if args.mode == "fast":
        fast_center_cancel(input_path, instrumental_path, vocals_path, deps_dir)
    else:
        high_quality_demucs(input_path, output_dir, instrumental_path, vocals_path, deps_dir)

    emit_result(
        True,
        "Vocal separation finished.",
        {
            "mode": "High Quality AI" if args.mode == "high" else "Fast Preview",
            "instrumentalPath": str(instrumental_path),
            "vocalsPath": str(vocals_path),
            "outputDir": str(output_dir),
        },
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        emit_result(False, str(error))
        sys.exit(1)
