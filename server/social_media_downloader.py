import argparse
import importlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from urllib.parse import parse_qs, quote, quote_plus, urlparse
from urllib.request import Request, urlopen

TIKTOK_APP_INFO = "7355728856979392262/musical_ly/35.1.3/2023501030/0"
TIKTOK_API_HOST = "api16-normal-c-useast1a.tiktokv.com"


def emit(payload):
    print(json.dumps(payload, ensure_ascii=True), flush=True)


def status(message):
    emit({"status": message})


def ok(message, data=None):
    emit({"ok": True, "message": message, "data": data or {}})


def fail(message, data=None):
    emit({"ok": False, "message": message, "data": data or {}})


def tail(text, limit=16):
    lines = [line.strip() for line in str(text or "").splitlines() if line.strip()]
    return "\n".join(lines[-limit:])


def ensure_deps(deps_dir):
    os.makedirs(deps_dir, exist_ok=True)
    if deps_dir not in sys.path:
        sys.path.insert(0, deps_dir)

    marker = os.path.join(deps_dir, ".wfv3_media_deps_updated")
    try:
        import yt_dlp  # noqa: F401
        import imageio_ffmpeg  # noqa: F401
        if os.path.exists(marker) and time.time() - os.path.getmtime(marker) < 24 * 60 * 60:
            return
    except Exception:
        pass

    status("Updating downloader engine...")
    cmd = [
        sys.executable,
        "-m",
        "pip",
        "install",
        "--upgrade",
        "--target",
        deps_dir,
        "yt-dlp",
        "imageio-ffmpeg",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError("Could not install yt-dlp. " + tail(proc.stderr or proc.stdout))

    importlib.invalidate_caches()
    import yt_dlp  # noqa: F401
    import imageio_ffmpeg  # noqa: F401
    try:
        with open(marker, "w", encoding="utf-8") as handle:
            handle.write(str(int(time.time())))
    except OSError:
        pass


def ffmpeg_path():
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.exists(exe):
            return exe
    except Exception:
        pass
    return shutil.which("ffmpeg") or ""


def ffmpeg_output(path):
    ffmpeg = ffmpeg_path()
    if not ffmpeg:
        return ""
    proc = subprocess.run([ffmpeg, "-hide_banner", "-i", path], capture_output=True, text=True)
    return (proc.stdout or "") + "\n" + (proc.stderr or "")


def mp4_is_ae_ready(path):
    info = ffmpeg_output(path).lower()
    if not info:
        return True
    has_h264 = "video: h264" in info or "video: avc1" in info
    has_420 = "yuv420p" in info and "yuv420p10" not in info
    has_audio = "audio:" in info
    has_ae_audio = not has_audio or "audio: aac" in info
    return has_h264 and has_420 and has_ae_audio


def replace_with_temp(source, temp):
    if os.path.exists(temp) and os.path.getsize(temp) > 0:
        os.replace(temp, source)
        return source
    raise RuntimeError("FFmpeg did not create a valid MP4.")


def finalize_ae_mp4(path):
    ffmpeg = ffmpeg_path()
    if not ffmpeg or not os.path.exists(path):
        return path

    temp = os.path.splitext(path)[0] + ".ae-temp.mp4"
    if os.path.exists(temp):
        try:
            os.remove(temp)
        except OSError:
            pass

    if mp4_is_ae_ready(path):
        status("Finalizing MP4 for After Effects...")
        cmd = [
            ffmpeg,
            "-y",
            "-i",
            path,
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            temp,
        ]
    else:
        status("Converting MP4 for After Effects...")
        cmd = [
            ffmpeg,
            "-y",
            "-i",
            path,
            "-map",
            "0:v:0",
            "-map",
            "0:a?",
            "-c:v",
            "libx264",
            "-preset",
            "medium",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-profile:v",
            "high",
            "-level",
            "4.2",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            temp,
        ]

    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        try:
            if os.path.exists(temp):
                os.remove(temp)
        except OSError:
            pass
        raise RuntimeError("FFmpeg could not make an After Effects compatible MP4. " + tail(proc.stderr or proc.stdout))
    return replace_with_temp(path, temp)


def newest_download(output_dir, wanted_ext, started_at):
    wanted_ext = "." + wanted_ext.lower().lstrip(".")
    matches = []
    for root, _, files in os.walk(output_dir):
        for name in files:
            lower = name.lower()
            if not lower.endswith(wanted_ext):
                continue
            if lower.endswith(".part") or ".part." in lower:
                continue
            path = os.path.join(root, name)
            try:
                stat = os.stat(path)
            except OSError:
                continue
            matches.append((stat.st_mtime, path))
    if not matches:
        return ""
    recent = [item for item in matches if item[0] >= started_at - 10]
    return max(recent or matches, key=lambda item: item[0])[1]


def is_spotify_url(url):
    try:
        host = urlparse(url).netloc.lower()
    except Exception:
        return False
    return host.endswith("spotify.com") or host.endswith("spotify.link")


def is_tiktok_url(url):
    try:
        host = urlparse(url).netloc.lower()
    except Exception:
        return False
    return host.endswith("tiktok.com") or host.endswith("tiktokv.com")


def extract_tiktok_music_id(url):
    try:
        parsed = urlparse(url)
    except Exception:
        return ""

    query = parse_qs(parsed.query)
    for key in ("share_music_id", "music_id", "musicId"):
        value = (query.get(key) or [""])[0]
        if re.fullmatch(r"\d{8,}", value or ""):
            return value

    match = re.search(r"/music/[^/?#]*-(\d{8,})(?:[/?#]|$)", parsed.path or "")
    return match.group(1) if match else ""


def is_tiktok_music_url(url):
    if not is_tiktok_url(url):
        return False
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    return "/music/" in (parsed.path or "").lower() or bool(extract_tiktok_music_id(url))


def spotify_fallback(url, output_dir):
    query = ""
    try:
        request = Request(
            "https://open.spotify.com/oembed?url=" + quote(url, safe=""),
            headers={"User-Agent": "WFV3/3.0.3"},
        )
        with urlopen(request, timeout=10) as response:
            data = json.loads(response.read().decode("utf-8", "replace"))
        title = str(data.get("title") or "").strip()
        author = str(data.get("author_name") or "").strip()
        query = " ".join([part for part in [title, author] if part]).strip()
    except Exception:
        query = ""

    if not query:
        query = "Spotify track " + url

    return {
        "action": "spotifySearch",
        "query": query,
        "searchUrl": "https://www.youtube.com/results?search_query=" + quote_plus(query),
        "folder": output_dir,
    }


def safe_filename(text, fallback):
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', " ", str(text or ""))
    text = re.sub(r"\s+", " ", text).strip(" .")
    return (text or fallback)[:150].strip(" .") or fallback


def unique_path(output_dir, name, ext):
    base = safe_filename(name, "TikTok sound")
    ext = "." + ext.lower().lstrip(".")
    candidate = os.path.join(output_dir, base + ext)
    counter = 2
    while os.path.exists(candidate):
        candidate = os.path.join(output_dir, "%s (%d)%s" % (base, counter, ext))
        counter += 1
    return candidate


def tiktok_audio_ext(url, content_type):
    lower = (content_type or "").lower()
    if "audio/mpeg" in lower or "audio/mp3" in lower or "mime_type=audio_mpeg" in url:
        return "mp3"
    if "audio/mp4" in lower or "audio/x-m4a" in lower or "mime_type=audio_mp4" in url:
        return "m4a"
    if "audio/webm" in lower or "mime_type=audio_webm" in url:
        return "webm"
    return "bin"


def download_first_url(urls, target_prefix):
    headers = {
        "User-Agent": "Mozilla/5.0",
        "Referer": "https://www.tiktok.com/",
    }
    last_error = None
    for media_url in urls:
        if not isinstance(media_url, str) or not media_url.startswith("http"):
            continue
        try:
            request = Request(media_url, headers=headers)
            with urlopen(request, timeout=45) as response:
                content_type = response.headers.get("Content-Type", "")
                ext = tiktok_audio_ext(media_url, content_type)
                target = target_prefix + "." + ext
                with open(target, "wb") as handle:
                    shutil.copyfileobj(response, handle)
            if os.path.getsize(target) > 0:
                return target, ext
            try:
                os.remove(target)
            except OSError:
                pass
        except Exception as exc:
            last_error = exc
    raise RuntimeError("TikTok gave a sound URL, but it could not be downloaded. " + str(last_error or ""))


def convert_to_mp3(source, target):
    ffmpeg = ffmpeg_path()
    if not ffmpeg:
        raise RuntimeError("FFmpeg is required to convert this TikTok sound to MP3.")
    cmd = [
        ffmpeg,
        "-y",
        "-i",
        source,
        "-vn",
        "-codec:a",
        "libmp3lame",
        "-q:a",
        "0",
        target,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError("FFmpeg could not convert the TikTok sound. " + tail(proc.stderr or proc.stdout))


def get_tiktok_music_info(music_id):
    from yt_dlp import YoutubeDL
    from yt_dlp.extractor.tiktok import TikTokSoundIE

    params = {
        "quiet": True,
        "extractor_args": {
            "tiktok": {
                "app_info": [TIKTOK_APP_INFO],
                "api_hostname": [TIKTOK_API_HOST],
            },
        },
        "http_headers": {"Referer": "https://www.tiktok.com/"},
    }
    last_error = None
    for attempt in range(4):
        try:
            with YoutubeDL(params) as ydl:
                ie = TikTokSoundIE(ydl)
                data = ie._call_api(
                    "music/aweme",
                    music_id,
                    query={
                        "music_id": music_id,
                        "cursor": 0,
                        "count": 1,
                        "type": 5,
                        "device_id": ie._DEVICE_ID,
                    },
                    note="Downloading TikTok sound info",
                )
            aweme = (data.get("aweme_list") or [{}])[0] or {}
            music = aweme.get("music") or {}
            if music:
                return music
            last_error = RuntimeError("TikTok did not return sound info for this music link.")
        except Exception as exc:
            last_error = exc
        if attempt < 3:
            time.sleep(1)
    raise RuntimeError(str(last_error or "TikTok did not return sound info for this music link."))


def download_tiktok_music(url, media_format, output_dir, deps_dir):
    if media_format != "mp3":
        raise RuntimeError("TikTok music links are audio-only. Choose MP3 to download the actual sound.")

    os.makedirs(output_dir, exist_ok=True)
    ensure_deps(deps_dir)

    music_id = extract_tiktok_music_id(url)
    if not music_id:
        raise RuntimeError("Could not read the TikTok music ID from this link.")

    status("Reading TikTok sound link...")
    music = get_tiktok_music_info(music_id)
    play_url = music.get("play_url") or {}
    urls = list(play_url.get("url_list") or [])
    uri = play_url.get("uri")
    if isinstance(uri, str) and uri.startswith("http"):
        urls.insert(0, uri)
    if not urls:
        raise RuntimeError("TikTok did not return a downloadable sound URL for this music link.")

    title = music.get("title") or "TikTok sound"
    author = music.get("author") or music.get("owner_handle") or ""
    final_name = " - ".join([part for part in [title, author] if part])
    final_path = unique_path(output_dir, final_name, "mp3")
    temp_prefix = final_path + ".download"

    status("Downloading TikTok sound...")
    source_path, source_ext = download_first_url(urls, temp_prefix)
    try:
        if source_ext == "mp3":
            shutil.move(source_path, final_path)
        else:
            convert_to_mp3(source_path, final_path)
    finally:
        if os.path.exists(source_path):
            try:
                os.remove(source_path)
            except OSError:
                pass

    return final_path


def run_ytdlp(url, media_format, output_dir, deps_dir):
    os.makedirs(output_dir, exist_ok=True)
    ensure_deps(deps_dir)

    env = os.environ.copy()
    env["PYTHONPATH"] = deps_dir + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")

    ffmpeg = ffmpeg_path()
    output_template = "%(extractor)s - %(title).180B [%(id)s].%(ext)s"
    cmd = [
        sys.executable,
        "-m",
        "yt_dlp",
        "--no-playlist",
        "--windows-filenames",
        "--no-mtime",
        "-P",
        output_dir,
        "-o",
        output_template,
        "--retries",
        "10",
        "--fragment-retries",
        "10",
        "--extractor-retries",
        "3",
        "--socket-timeout",
        "30",
        "--retry-sleep",
        "exp=1:20",
        "--geo-bypass",
    ]
    if ffmpeg:
        cmd.extend(["--ffmpeg-location", ffmpeg])

    if media_format == "mp3":
        cmd.extend(["-x", "--audio-format", "mp3", "--audio-quality", "0"])
    else:
        cmd.extend([
            "-f",
            "bv*[ext=mp4][vcodec^=avc1]+ba[ext=m4a]/bv*[ext=mp4][vcodec^=h264]+ba[ext=m4a]/b[ext=mp4][vcodec^=avc1]/b[ext=mp4][vcodec^=h264]/bv*+ba/b",
            "--merge-output-format",
            "mp4",
            "--remux-video",
            "mp4",
        ])

    if is_tiktok_url(url):
        cmd.extend([
            "--add-header",
            "Referer:https://www.tiktok.com/",
            "--extractor-args",
            "tiktok:app_info=%s;api_hostname=%s" % (TIKTOK_APP_INFO, TIKTOK_API_HOST),
        ])

    status("Downloading " + media_format.upper() + "...")
    started_at = time.time()
    attempts = [
        ("normal", []),
        ("IPv4 retry", ["--force-ipv4"]),
    ]
    combined = ""
    for attempt_name, extra_args in attempts:
        if attempt_name != "normal":
            status("Download failed. Retrying with IPv4...")
        run_cmd = cmd + extra_args + [url]
        proc = subprocess.run(run_cmd, capture_output=True, text=True, env=env)
        combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
        if proc.returncode == 0:
            break
    else:
        message = tail(combined) or "yt-dlp failed."
        raise RuntimeError(message + "\nTry again later, or update yt-dlp/FFmpeg if this keeps happening.")

    downloaded = newest_download(output_dir, media_format, started_at)
    if not downloaded:
        raise RuntimeError("Downloaded, but the output file was not found.")
    if media_format == "mp4":
        downloaded = finalize_ae_mp4(downloaded)
    return downloaded


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url")
    parser.add_argument("--format", choices=["mp4", "mp3"])
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--deps-dir", required=True)
    parser.add_argument("--install-deps", action="store_true")
    args = parser.parse_args()

    if args.install_deps:
        try:
            ensure_deps(args.deps_dir)
            ok("Download Media cache is ready.", {"depsDir": args.deps_dir})
            return 0
        except Exception as exc:
            fail(str(exc) or "Download Media setup failed.")
            return 1

    if not args.url or not args.format:
        fail("Download Media needs --url and --format.")
        return 1

    if not args.url.lower().startswith(("http://", "https://")):
        fail("Enter a valid link.")
        return 1

    try:
        if is_spotify_url(args.url):
            data = spotify_fallback(args.url, args.output_dir)
            ok("Spotify uses DRM. Opening a YouTube search instead.", data)
            return 0

        if is_tiktok_music_url(args.url):
            path = download_tiktok_music(args.url, args.format, args.output_dir, args.deps_dir)
        else:
            path = run_ytdlp(args.url, args.format, args.output_dir, args.deps_dir)
        ok("Downloaded " + args.format.upper() + ".", {"path": path, "folder": args.output_dir})
        return 0
    except Exception as exc:
        message = str(exc) or "Download failed."
        if "DRM" in message or "drm" in message.lower():
            message = "This link uses DRM, so it cannot be downloaded directly."
        elif "No working app info" in message:
            message = "TikTok blocked this sound endpoint. Try a normal TikTok video link using that sound."
        fail(message)
        return 1


if __name__ == "__main__":
    sys.exit(main())
