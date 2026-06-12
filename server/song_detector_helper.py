import argparse
import importlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0


def emit(payload):
    print(json.dumps(payload, ensure_ascii=True), flush=True)


def status(message):
    emit({"status": message})


def ok(message, data=None):
    emit({"ok": True, "message": message, "data": data or {}})


def fail(message, data=None):
    emit({"ok": False, "message": message, "data": data or {}})


def tail(text, limit=12):
    lines = [line.strip() for line in str(text or "").splitlines() if line.strip()]
    return "\n".join(lines[-limit:])


def ensure_deps(deps_dir):
    os.makedirs(deps_dir, exist_ok=True)
    if deps_dir not in sys.path:
        sys.path.insert(0, deps_dir)
    try:
        import imageio_ffmpeg  # noqa: F401
        return
    except Exception:
        pass

    status("Installing local audio tools...")
    cmd = [
        sys.executable,
        "-m",
        "pip",
        "install",
        "--upgrade",
        "--target",
        deps_dir,
        "imageio-ffmpeg>=0.5.1",
    ]
    kwargs = {"capture_output": True, "text": True}
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    proc = subprocess.run(cmd, **kwargs)
    if proc.returncode != 0:
        raise RuntimeError("Could not install local audio tools. " + tail(proc.stderr or proc.stdout))
    importlib.invalidate_caches()


def ffmpeg_path(deps_dir):
    ensure_deps(deps_dir)
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.exists(exe):
            return exe
    except Exception:
        pass
    found = shutil.which("ffmpeg")
    if found:
        return found
    raise RuntimeError("ffmpeg was not found.")


def make_sample(input_path, deps_dir, start_sec, sample_seconds):
    if not os.path.exists(input_path):
        raise RuntimeError("Selected media file does not exist.")
    ffmpeg = ffmpeg_path(deps_dir)
    sample_dir = os.path.join(tempfile.gettempdir(), "wfv3_song_detector")
    os.makedirs(sample_dir, exist_ok=True)
    output_path = os.path.join(sample_dir, "song_sample_%s.mp3" % uuid.uuid4().hex)
    cmd = [
        ffmpeg,
        "-y",
        "-hide_banner",
        "-ss",
        str(max(0.0, float(start_sec))),
        "-i",
        input_path,
        "-t",
        str(max(5.0, min(24.0, float(sample_seconds)))),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "44100",
        "-b:a",
        "96k",
        "-f",
        "mp3",
        output_path,
    ]
    kwargs = {"capture_output": True, "text": True}
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    proc = subprocess.run(cmd, **kwargs)
    if proc.returncode != 0:
        raise RuntimeError("Could not create song sample. " + tail(proc.stderr or proc.stdout))
    if not os.path.exists(output_path) or os.path.getsize(output_path) < 1024:
        raise RuntimeError("The selected file did not produce a usable audio sample.")
    return output_path


def multipart_body(fields, file_path):
    boundary = "----WFV3SongDetector%s" % uuid.uuid4().hex
    chunks = []
    for key, value in fields.items():
        chunks.append(("--%s\r\n" % boundary).encode("utf-8"))
        chunks.append(('Content-Disposition: form-data; name="%s"\r\n\r\n' % key).encode("utf-8"))
        chunks.append(str(value).encode("utf-8"))
        chunks.append(b"\r\n")
    chunks.append(("--%s\r\n" % boundary).encode("utf-8"))
    file_header = (
        'Content-Disposition: form-data; name="file"; filename="%s"\r\n'
        "Content-Type: audio/mpeg\r\n\r\n"
    ) % os.path.basename(file_path)
    chunks.append(file_header.encode("utf-8"))
    with open(file_path, "rb") as handle:
        chunks.append(handle.read())
    chunks.append(b"\r\n")
    chunks.append(("--%s--\r\n" % boundary).encode("utf-8"))
    return b"".join(chunks), "multipart/form-data; boundary=%s" % boundary


def audd_error_message(payload):
    error = payload.get("error") if isinstance(payload, dict) else None
    if isinstance(error, dict):
        parts = []
        if error.get("error_code") is not None:
            parts.append("#%s" % error.get("error_code"))
        if error.get("error_message"):
            parts.append(str(error.get("error_message")))
        if parts:
            return "AudD error " + " - ".join(parts)
    if isinstance(error, str) and error:
        return "AudD error: " + error
    return "AudD returned an error."


def first_url(value):
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        for key in ("url", "link", "href"):
            if value.get(key):
                return value.get(key)
    return ""


def normalize_result(payload):
    result = payload.get("result") if isinstance(payload, dict) else None
    if isinstance(result, list):
        result = result[0] if result else None
    if not isinstance(result, dict):
        return {"match": False}

    spotify = result.get("spotify") if isinstance(result.get("spotify"), dict) else {}
    apple_music = result.get("apple_music") if isinstance(result.get("apple_music"), dict) else {}
    deezer = result.get("deezer") if isinstance(result.get("deezer"), dict) else {}
    spotify_url = ""
    external_urls = spotify.get("external_urls") if isinstance(spotify.get("external_urls"), dict) else {}
    if external_urls.get("spotify"):
        spotify_url = external_urls.get("spotify")
    elif spotify.get("href"):
        spotify_url = spotify.get("href")

    return {
        "match": True,
        "artist": result.get("artist") or "",
        "title": result.get("title") or "",
        "album": result.get("album") or "",
        "release_date": result.get("release_date") or "",
        "label": result.get("label") or "",
        "timecode": result.get("timecode") or "",
        "song_link": result.get("song_link") or first_url(result.get("song")) or "",
        "spotify_url": spotify_url,
        "apple_music_url": apple_music.get("url") or "",
        "deezer_url": first_url(deezer),
    }


def recognize(sample_path, api_token):
    status("Uploading song sample to AudD...")
    fields = {
        "api_token": api_token,
        "return": "apple_music,spotify,deezer,musicbrainz",
    }
    body, content_type = multipart_body(fields, sample_path)
    request = Request(
        "https://api.audd.io/",
        data=body,
        headers={
            "Content-Type": content_type,
            "Content-Length": str(len(body)),
            "User-Agent": "WFV3-SongDetector/3.1.3",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=60) as response:
            text = response.read().decode("utf-8", "replace")
    except HTTPError as error:
        text = error.read().decode("utf-8", "replace")
        try:
            payload = json.loads(text)
            raise RuntimeError(audd_error_message(payload))
        except json.JSONDecodeError:
            raise RuntimeError("AudD HTTP error %s. %s" % (error.code, tail(text)))
    except URLError as error:
        raise RuntimeError("Could not reach AudD: %s" % error)

    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        raise RuntimeError("AudD returned invalid JSON. " + tail(text))

    if payload.get("status") == "error":
        raise RuntimeError(audd_error_message(payload))
    return normalize_result(payload)


def main():
    parser = argparse.ArgumentParser(description="WF V3 song detector helper")
    parser.add_argument("--input", required=True)
    parser.add_argument("--api-token", required=True)
    parser.add_argument("--start-sec", type=float, default=0.0)
    parser.add_argument("--sample-seconds", type=float, default=20.0)
    parser.add_argument("--deps-dir", required=True)
    args = parser.parse_args()

    sample_path = ""
    try:
        token = (args.api_token or "").strip() or "test"
        status("Creating song sample...")
        sample_path = make_sample(args.input, args.deps_dir, args.start_sec, args.sample_seconds)
        data = recognize(sample_path, token)
        if data.get("match"):
            ok("Song found.", data)
        else:
            ok("No song match found.", data)
    except Exception as error:
        fail(str(error))
    finally:
        if sample_path:
            try:
                os.remove(sample_path)
            except OSError:
                pass


if __name__ == "__main__":
    main()
