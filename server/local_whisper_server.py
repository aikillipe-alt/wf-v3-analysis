import json
import os
import re
import shutil
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode
from urllib.parse import urlparse
from urllib.request import Request
from urllib.request import urlopen


HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8787"))
MODEL_NAME = os.environ.get("LOCAL_WHISPER_MODEL", "base")
APP_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "AutoAISubtitles"
PY_TAG = f"py{sys.version_info.major}{sys.version_info.minor}"
DEPS_DIR = APP_DIR / f"pydeps_whisper_v2_{PY_TAG}"
MODEL_DIR = APP_DIR / "models"
TRANSLATE_DIR = APP_DIR / "translate_packages"
MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "200"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
CREATE_NO_WINDOW = 0x08000000 if os.name == "nt" else 0

LANGUAGE_ALIASES = {
    "": "",
    "auto": "",
    "original": "original",
    "zh-cn": "zh",
    "zh-hans": "zh",
    "zh-hant": "zt",
    "pt-br": "pt",
}


def run_silent(command):
    kwargs = {
        "stdout": subprocess.DEVNULL,
        "stderr": subprocess.STDOUT,
    }
    if CREATE_NO_WINDOW:
        kwargs["creationflags"] = CREATE_NO_WINDOW
    subprocess.check_call(command, **kwargs)


def ensure_deps():
    APP_DIR.mkdir(parents=True, exist_ok=True)
    DEPS_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    TRANSLATE_DIR.mkdir(parents=True, exist_ok=True)

    if str(DEPS_DIR) not in sys.path:
        sys.path.insert(0, str(DEPS_DIR))

    try:
        import faster_whisper  # noqa: F401
        return
    except Exception:
        pass

    if DEPS_DIR.exists():
        print("Refreshing local Whisper dependency cache...", flush=True)
        shutil.rmtree(DEPS_DIR)
        DEPS_DIR.mkdir(parents=True, exist_ok=True)

    print("[ 15% ] Preparing local subtitle tools...", flush=True)
    run_silent(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--target",
            str(DEPS_DIR),
            "faster-whisper>=1.1.0",
        ]
    )

    if str(DEPS_DIR) not in sys.path:
        sys.path.insert(0, str(DEPS_DIR))


def ensure_translate_deps():
    ensure_deps()
    try:
        import argostranslate.package  # noqa: F401
        import argostranslate.translate  # noqa: F401
        return
    except Exception:
        pass

    print("[ 35% ] Preparing local subtitle translator...", flush=True)
    run_silent(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--target",
            str(DEPS_DIR),
            "argostranslate>=1.9.6",
        ]
    )

    if str(DEPS_DIR) not in sys.path:
        sys.path.insert(0, str(DEPS_DIR))


def send_json(handler, status, payload):
    body = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def parse_content_disposition(value):
    result = {}
    for part in str(value or "").split(";"):
        if "=" not in part:
            continue
        key, raw = part.split("=", 1)
        result[key.strip().lower()] = raw.strip().strip('"')
    return result


def parse_multipart(content_type, body):
    match = re.search(r"boundary=([^;]+)", content_type or "", re.I)
    if not match:
        raise ValueError("Missing multipart boundary.")

    boundary = ("--" + match.group(1)).encode("utf-8")
    fields = {}
    file_info = None

    for part in body.split(boundary):
        if not part or part in (b"--\r\n", b"--"):
            continue
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.endswith(b"--\r\n"):
            part = part[:-4]
        elif part.endswith(b"\r\n"):
            part = part[:-2]

        header_blob, sep, data = part.partition(b"\r\n\r\n")
        if not sep:
            continue

        headers = {}
        for line in header_blob.decode("utf-8", "replace").split("\r\n"):
            if ":" in line:
                key, value = line.split(":", 1)
                headers[key.strip().lower()] = value.strip()

        disposition = parse_content_disposition(headers.get("content-disposition"))
        name = disposition.get("name")
        if not name:
            continue

        if name == "file":
            file_info = {
                "filename": disposition.get("filename", "upload.bin"),
                "mime_type": headers.get("content-type", "application/octet-stream"),
                "data": data,
            }
        else:
            fields[name] = data.decode("utf-8", "replace")

    if not file_info:
        raise ValueError("Missing file upload.")

    return fields, file_info


def balance_lines(text, max_line_chars):
    if len(text) <= max_line_chars:
        return text

    words = text.split()
    best_index = 1
    best_score = 10**9
    for index in range(1, len(words)):
        left = " ".join(words[:index])
        right = " ".join(words[index:])
        if len(left) > max_line_chars or len(right) > max_line_chars:
            continue
        score = abs(len(left) - len(right))
        if score < best_score:
            best_score = score
            best_index = index

    return " ".join(words[:best_index]) + "\n" + " ".join(words[best_index:])


def build_captions_from_words(words, max_chars, max_words, max_seconds):
    captions = []
    current = []
    current_start = None

    def flush():
        nonlocal current, current_start
        if not current:
            return
        text = " ".join(item["word"] for item in current)
        text = re.sub(r"\s+([,.!?;:])", r"\1", text).strip()
        captions.append(
            {
                "start": current_start,
                "end": current[-1]["end"],
                "text": balance_lines(text, max_chars),
            }
        )
        current = []
        current_start = None

    for word in words:
        text = str(word.get("word", "")).strip()
        if not text:
            continue

        start = float(word.get("start", 0.0))
        end = float(word.get("end", start))
        proposed = current + [{"word": text, "start": start, "end": end}]
        proposed_text = " ".join(item["word"] for item in proposed)
        segment_start = current_start if current_start is not None else start

        if current and (
            len(proposed) > max_words
            or len(proposed_text) > max_chars * 2
            or end - segment_start > max_seconds
        ):
            flush()

        if current_start is None:
            current_start = start
        current.append({"word": text, "start": start, "end": end})

    flush()
    return captions


def build_captions_from_segments(segment_items, max_chars):
    captions = []
    for segment in segment_items:
        text = re.sub(r"\s+", " ", str(segment.get("text", "")).strip())
        if not text:
            continue
        captions.append(
            {
                "start": float(segment.get("start", 0.0)),
                "end": float(segment.get("end", segment.get("start", 0.0))),
                "text": balance_lines(text, max_chars),
            }
        )
    return captions


def normalize_language_code(value):
    code = str(value or "").strip().lower().replace("_", "-")
    if code in LANGUAGE_ALIASES:
        return LANGUAGE_ALIASES[code]
    if "-" in code:
        return code.split("-", 1)[0]
    return code


def google_translate_code(code):
    code = normalize_language_code(code)
    if code == "zh":
        return "zh-CN"
    if code == "zt":
        return "zh-TW"
    if code == "jw":
        return "jv"
    return code


def whisper_language_code(code):
    code = normalize_language_code(code)
    if code == "zt":
        return "zh"
    if code == "fil":
        return "tl"
    if code == "jv":
        return "jw"
    return code


def google_translate_one(text, from_code, to_code):
    if not text:
        return text
    source = google_translate_code(from_code) or "auto"
    target = google_translate_code(to_code)
    if not target or target == "original":
        return text
    params = urlencode(
        {
            "client": "gtx",
            "sl": source,
            "tl": target,
            "dt": "t",
            "q": text,
        }
    )
    request = Request(
        "https://translate.googleapis.com/translate_a/single?" + params,
        headers={"User-Agent": "Mozilla/5.0"},
    )
    with urlopen(request, timeout=12) as response:
        parsed = json.loads(response.read().decode("utf-8"))
    if not parsed or not parsed[0]:
        return text
    translated = "".join(part[0] or "" for part in parsed[0])
    return translated or text


def google_translate_text_items(text_items, from_code, to_code):
    translated = []
    for text in text_items:
        translated.append(google_translate_one(text, from_code, to_code) if text else text)
    return translated


def get_installed_argos_language(code):
    import argostranslate.translate

    code = normalize_language_code(code)
    for language in argostranslate.translate.get_installed_languages():
        if normalize_language_code(getattr(language, "code", "")) == code:
            return language
    return None


def install_argos_package(from_code, to_code):
    import argostranslate.package

    from_code = normalize_language_code(from_code)
    to_code = normalize_language_code(to_code)
    argostranslate.package.update_package_index()
    available_packages = argostranslate.package.get_available_packages()
    for package in available_packages:
        if normalize_language_code(package.from_code) == from_code and normalize_language_code(package.to_code) == to_code:
            package_path = Path(package.download())
            argostranslate.package.install_from_path(str(package_path))
            return True
    return False


def get_argos_translation(from_code, to_code):
    from_code = normalize_language_code(from_code)
    to_code = normalize_language_code(to_code)
    source = get_installed_argos_language(from_code)
    target = get_installed_argos_language(to_code)
    if not source or not target:
        if not install_argos_package(from_code, to_code):
            return None
        source = get_installed_argos_language(from_code)
        target = get_installed_argos_language(to_code)
    if not source or not target:
        return None
    return source.get_translation(target)


def translate_text_items(text_items, from_code, to_code):
    if normalize_language_code(from_code) == normalize_language_code(to_code):
        return text_items

    from_code = normalize_language_code(from_code)
    to_code = normalize_language_code(to_code)
    if not from_code:
        raise ValueError("Could not detect the audio language for translation.")

    try:
        return google_translate_text_items(text_items, from_code, to_code)
    except Exception as online_error:
        print("Online subtitle translation failed: " + str(online_error), flush=True)

    ensure_translate_deps()
    direct = get_argos_translation(from_code, to_code)
    if direct:
        return [direct.translate(text) if text else text for text in text_items]

    if from_code != "en" and to_code != "en":
        to_english = get_argos_translation(from_code, "en")
        from_english = get_argos_translation("en", to_code)
        if to_english and from_english:
            translated = []
            for text in text_items:
                if text:
                    translated.append(from_english.translate(to_english.translate(text)))
                else:
                    translated.append(text)
            return translated

    raise ValueError(
        "No offline translation pack is available for "
        + from_code
        + " -> "
        + to_code
        + ". Check internet, or try Original or English."
    )


def translate_captions(captions, from_code, to_code):
    texts = [caption.get("text", "") for caption in captions]
    translated = translate_text_items(texts, from_code, to_code)
    out = []
    for index, caption in enumerate(captions):
        item = dict(caption)
        item["text"] = translated[index]
        out.append(item)
    return out


def translate_segments(segment_items, from_code, to_code):
    texts = [segment.get("text", "") for segment in segment_items]
    translated = translate_text_items(texts, from_code, to_code)
    out = []
    for index, segment in enumerate(segment_items):
        item = dict(segment)
        item["text"] = translated[index]
        out.append(item)
    return out


def split_words_evenly(words, chunk_count):
    if chunk_count <= 1 or len(words) <= 1:
        return [words]
    chunks = []
    total = len(words)
    for index in range(chunk_count):
        start = int(round(index * total / chunk_count))
        end = int(round((index + 1) * total / chunk_count))
        chunk = words[start:end]
        if chunk:
            chunks.append(chunk)
    return chunks or [words]


def build_captions_from_translated_segments(segment_items, max_chars, max_words, max_seconds):
    captions = []
    for segment in segment_items:
        text = re.sub(r"\s+", " ", str(segment.get("text", "")).strip())
        if not text:
            continue
        start = float(segment.get("start", 0.0))
        end = float(segment.get("end", start))
        duration = max(0.1, end - start)
        words = text.split()
        word_count = max(1, len(words))
        by_words = max(1, int((word_count + max_words - 1) / max_words))
        by_seconds = max(1, int((duration + max_seconds - 0.001) / max_seconds))
        by_chars = max(1, int((len(text) + max_chars - 1) / max_chars))
        chunk_count = max(by_words, by_seconds, by_chars)
        chunks = split_words_evenly(words, chunk_count)
        for index, chunk in enumerate(chunks):
            chunk_start = start + duration * index / len(chunks)
            chunk_end = start + duration * (index + 1) / len(chunks)
            captions.append(
                {
                    "start": chunk_start,
                    "end": chunk_end,
                    "text": balance_lines(" ".join(chunk), max_chars),
                }
            )
    return captions


def transcribe_file(file_path, language, output_language, max_chars, max_words, max_seconds):
    from faster_whisper import WhisperModel

    source_language = whisper_language_code(language)
    target_language = normalize_language_code(output_language)
    if target_language in ("", "original", source_language):
        task = "transcribe"
    elif target_language == "en":
        task = "translate"
    else:
        task = "transcribe"

    model = WhisperModel(
        MODEL_NAME,
        device="cpu",
        compute_type="int8",
        download_root=str(MODEL_DIR),
    )

    segments, info = model.transcribe(
        str(file_path),
        language=source_language or None,
        task=task,
        word_timestamps=True,
        vad_filter=True,
    )

    words = []
    segment_items = []
    transcript_parts = []
    for segment in segments:
        transcript_parts.append(segment.text)
        segment_items.append(
            {
                "start": float(segment.start),
                "end": float(segment.end),
                "text": str(segment.text or "").strip(),
            }
        )
        if segment.words:
            for word in segment.words:
                words.append(
                    {
                        "word": word.word.strip(),
                        "start": float(word.start),
                        "end": float(word.end),
                    }
                )

    captions = build_captions_from_words(words, max_chars, max_words, max_seconds)
    if not captions:
        captions = build_captions_from_segments(segment_items, max_chars)
    detected_language = getattr(info, "language", None)
    source_for_translation = source_language or normalize_language_code(detected_language)
    if target_language not in ("", "original", "en", source_for_translation):
        translated_segments = translate_segments(segment_items, source_for_translation, target_language)
        captions = build_captions_from_translated_segments(translated_segments, max_chars, max_words, max_seconds)
        transcript_parts = [segment.get("text", "") for segment in translated_segments]

    return {
        "captions": captions,
        "text": " ".join(part.strip() for part in transcript_parts if part.strip()),
        "model": f"local-whisper-{MODEL_NAME}",
        "meta": {
            "task": task,
            "language": detected_language,
            "outputLanguage": target_language or "original",
            "duration": getattr(info, "duration", None),
            "wordCount": len(words),
        },
    }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print("[%s] %s" % (self.log_date_time_string(), fmt % args), flush=True)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path != "/health":
            send_json(self, 404, {"error": "Use GET /health or POST /transcribe."})
            return

        send_json(
            self,
            200,
            {
                "ok": True,
                "engine": "local-whisper",
                "model": MODEL_NAME,
                "task": "transcribe/translate",
                "maxUploadMb": MAX_UPLOAD_MB,
            },
        )

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/transcribe":
            send_json(self, 404, {"error": "Use POST /transcribe."})
            return

        try:
            content_length = int(self.headers.get("content-length", "0"))
            if content_length > MAX_UPLOAD_BYTES:
                raise ValueError(f"Upload is larger than {MAX_UPLOAD_MB} MB.")

            body = self.rfile.read(content_length)
            fields, uploaded = parse_multipart(self.headers.get("content-type"), body)
            language = str(fields.get("language", "")).strip()
            output_language = str(fields.get("outputLanguage", "original")).strip()
            max_chars = max(18, int(float(fields.get("maxChars", "42"))))
            max_words = max(1, min(20, int(float(fields.get("maxWords", "7")))))
            max_seconds = max(0.5, min(10.0, float(fields.get("maxSeconds", "3.0"))))

            suffix = Path(uploaded["filename"]).suffix or ".bin"
            with NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
                temp_file.write(uploaded["data"])
                temp_path = Path(temp_file.name)

            try:
                result = transcribe_file(temp_path, language, output_language, max_chars, max_words, max_seconds)
            finally:
                temp_path.unlink(missing_ok=True)

            send_json(self, 200, result)
        except Exception as error:
            send_json(self, 500, {"error": str(error)})


def main():
    if "--install-deps" in sys.argv:
        ensure_deps()
        print("Auto Subtitles dependencies are ready.", flush=True)
        return
    if "--warmup" in sys.argv:
        ensure_deps()
        from faster_whisper import WhisperModel

        WhisperModel(
            MODEL_NAME,
            device="cpu",
            compute_type="int8",
            download_root=str(MODEL_DIR),
        )
        print("Auto Subtitles model cache is ready.", flush=True)
        return

    ensure_deps()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print(f"Auto Subtitles local server listening on http://{HOST}:{PORT}", flush=True)
    print(f"Model: {MODEL_NAME}", flush=True)
    print("Task: transcribe/translate", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
