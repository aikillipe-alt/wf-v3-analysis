import atexit
import ctypes
import json
import os
import sys
import time


VK_SHIFT = 0x10
VK_LSHIFT = 0xA0
VK_RSHIFT = 0xA1
VK_E = 0x45
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32

user32.GetForegroundWindow.restype = ctypes.c_void_p
user32.GetWindowThreadProcessId.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_ulong)]
user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
user32.GetAsyncKeyState.restype = ctypes.c_short
kernel32.OpenProcess.argtypes = [ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
kernel32.OpenProcess.restype = ctypes.c_void_p
kernel32.CloseHandle.argtypes = [ctypes.c_void_p]
kernel32.QueryFullProcessImageNameW.argtypes = [
    ctypes.c_void_p,
    ctypes.c_ulong,
    ctypes.c_wchar_p,
    ctypes.POINTER(ctypes.c_ulong),
]
kernel32.QueryFullProcessImageNameW.restype = ctypes.c_int


def key_down(vk):
    return bool(user32.GetAsyncKeyState(vk) & 0x8000)


def foreground_process_name():
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return ""
    pid = ctypes.c_ulong()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if not pid.value:
        return ""
    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid.value)
    if not handle:
        return ""
    try:
        size = ctypes.c_ulong(1024)
        buffer = ctypes.create_unicode_buffer(size.value)
        if not kernel32.QueryFullProcessImageNameW(handle, 0, buffer, ctypes.byref(size)):
            return ""
        return os.path.basename(buffer.value).lower()
    finally:
        kernel32.CloseHandle(handle)


def process_alive(pid):
    try:
        pid = int(pid)
    except Exception:
        return False
    if pid <= 0:
        return False
    handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid)
    if not handle:
        return False
    kernel32.CloseHandle(handle)
    return True


def acquire_lock(lock_path):
    try:
        if os.path.exists(lock_path):
            with open(lock_path, "r", encoding="utf-8") as handle:
                old_pid = handle.read().strip()
            if process_alive(old_pid):
                return False
    except Exception:
        pass
    try:
        with open(lock_path, "w", encoding="utf-8") as handle:
            handle.write(str(os.getpid()))
    except Exception:
        return False
    return True


def release_lock(lock_path):
    try:
        with open(lock_path, "r", encoding="utf-8") as handle:
            if handle.read().strip() != str(os.getpid()):
                return
        os.remove(lock_path)
    except Exception:
        pass


def write_flag(flag_path):
    payload = {
        "event": "shift_e",
        "time": time.time(),
        "pid": os.getpid(),
    }
    tmp_path = flag_path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, separators=(",", ":"))
    os.replace(tmp_path, flag_path)


def main():
    flag_path = sys.argv[1] if len(sys.argv) > 1 else ""
    if not flag_path:
        return 1
    flag_path = os.path.abspath(flag_path)
    folder = os.path.dirname(flag_path)
    if folder and not os.path.isdir(folder):
        os.makedirs(folder, exist_ok=True)
    lock_path = flag_path + ".lock"
    if not acquire_lock(lock_path):
        return 0
    atexit.register(release_lock, lock_path)

    was_down = False
    last_trigger = 0.0
    while True:
        try:
            shift = key_down(VK_SHIFT) or key_down(VK_LSHIFT) or key_down(VK_RSHIFT)
            pressed = shift and key_down(VK_E)
            now = time.time()
            if pressed and not was_down and now - last_trigger > 0.45:
                if foreground_process_name() == "afterfx.exe":
                    write_flag(flag_path)
                    last_trigger = now
            was_down = pressed
        except Exception:
            pass
        time.sleep(0.035)


if __name__ == "__main__":
    raise SystemExit(main())
