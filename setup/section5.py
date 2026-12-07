"""Section 5 verification. Run from the extracted TD Desk kit with Python 3."""
import argparse
import base64
import hashlib
import json
import os
import socket
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path.home() / "Library/Caches/TD-Desk-Section-5"
QWEN = "TD-Desk-9B-Q4_K_M.gguf"
F16 = "mmproj-F16.gguf"
Q8 = "mmproj-Qwen3.5-9B-Q8_0.gguf"
UPSTREAM = "https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/3885219b6810b007914f3a7950a8d1b469d598a5/"
RAW = "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8"
FILES = {
    QWEN: (5680522464, "441dca76cc282325b8696e895095736857dacce1381408a34e12f2e93b030af6"),
    F16: (918166080, "f70dc3509053962b0d0d3ee8a7eacebf5d60aa560cad78254ae8698516ae029f"),
    Q8: (749734464, "602cef41c02facf9767f1a8fa5b70fac9d2acd4d2009cb7c9aadc3009df39ac4"),
}
URLS = {
    QWEN: UPSTREAM + "Qwen3.5-9B-Q4_K_M.gguf",
    F16: UPSTREAM + F16,
    Q8: "https://huggingface.co/cmp-nct/Qwen3.5-9B-GGUF/resolve/f5780fcea00c2879732aafb9cafa599611db3869/" + Q8,
}


def verify(path, size, digest):
    if path.stat().st_size != size:
        raise ValueError(f"Size mismatch: {path}")
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    if h.hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch: {path}")
    print("Verified", path.name, size, digest, flush=True)


def asset(name):
    for path in (ROOT / "models" / name, CACHE / name):
        if path.is_file():
            verify(path, *FILES[name])
            return path
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=CACHE) as tmp:
        path = Path(tmp.name)
        subprocess.run(["curl", "-fL", "--retry", "2", "-o", path, URLS[name]], check=True)
        if name == QWEN:
            verify(path, FILES[name][0], RAW)
            with path.open("r+b") as model:
                for offset, patch in [(139, "name.patch"), (10934942, "chat-template.patch")]:
                    model.seek(offset)
                    model.write((ROOT / "setup" / patch).read_bytes())
        verify(path, *FILES[name])
        target = CACHE / name
        # Publish only complete verified bytes. The temporary link is removed on exit.
        try:
            os.link(path, target)
        except FileExistsError:
            verify(target, *FILES[name])
        return target


def check_catalog(installed):
    catalog = json.loads((ROOT / "setup/model-catalog.json").read_text())
    for row in catalog:
        if not row["name"].endswith(".gguf"):
            continue
        name = row["name"]
        print(name, row["size"], row["sha256"])
        if name in FILES and FILES[name] != (row["size"], row["sha256"]):
            raise ValueError(f"Kit pin mismatch: {name}")
        path = ROOT / "models" / name
        if installed and (path.exists() or row.get("group") == "core"):
            verify(path, row["size"], row["sha256"])


def stop_server(proc, grace_seconds=10):
    """Reap our test server and preserve its peak RSS when available."""
    if proc.returncode is not None:
        return None
    # Popen.terminate() polls first on POSIX, which can reap the child before wait4.
    import signal
    def send(sig):
        try:
            os.kill(proc.pid, sig)
        except ProcessLookupError:
            pass
    send(signal.SIGTERM)
    deadline = time.monotonic() + grace_seconds
    while True:
        pid, status, usage = os.wait4(proc.pid, os.WNOHANG)
        if pid:
            break
        if time.monotonic() >= deadline:
            send(signal.SIGKILL)
            _, status, usage = os.wait4(proc.pid, 0)
            break
        time.sleep(0.05)
    proc.returncode = os.waitstatus_to_exitcode(status)
    return usage


def vision(binary, model, projector):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    address = f"http://127.0.0.1:{port}"
    command = [binary, "-m", model, "--mmproj", projector, "--host", "127.0.0.1",
               "--port", str(port), "-c", "16384", "-b", "256", "-ub", "128",
               "-ngl", "999", "-ctk", "q8_0", "-ctv", "q8_0", "-fa", "on",
               "--parallel", "1", "--no-warmup", "--image-max-tokens", "1024"]
    log = CACHE / (projector.name + ".log")
    with log.open("w") as output:
        proc = subprocess.Popen(command, stdout=output, stderr=output)
        try:
            for _ in range(240):
                if proc.poll() is not None:
                    raise RuntimeError(f"Server exited. See {log}")
                try:
                    with urllib.request.urlopen(address + "/health", timeout=2) as response:
                        if response.status == 200:
                            break
                except OSError:
                    pass
                time.sleep(1)
            else:
                raise TimeoutError(f"Server startup timed out. See {log}")
            image = base64.b64encode((ROOT / "setup/vision-check.png").read_bytes()).decode()
            content = [{"type": "text", "text": "Read the number in the image. Reply with the number only."},
                       {"type": "image_url", "image_url": {"url": "data:image/png;base64," + image}}]
            payload = {"messages": [{"role": "user", "content": content}], "temperature": 0,
                       "max_tokens": 128, "chat_template_kwargs": {"enable_thinking": False}}
            request = urllib.request.Request(address + "/v1/chat/completions", json.dumps(payload).encode(),
                                             {"Content-Type": "application/json"})
            with urllib.request.urlopen(request, timeout=240) as response:
                answer = json.load(response)["choices"][0]["message"]["content"].strip()
            if answer != "416":
                raise ValueError(f"{projector.name}: expected 416, got {answer!r}")
            print("PASS image answer 416:", projector.name, flush=True)
        finally:
            usage = stop_server(proc)
            if usage is not None:
                print("Server peak RSS (macOS bytes):", usage.ru_maxrss, projector.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["catalog", "installed", "vision"])
    args = parser.parse_args()
    check_catalog(args.mode == "installed")
    if args.mode == "vision":
        import platform
        if platform.system() != "Darwin" or platform.machine() != "arm64":
            raise SystemExit("Requires native Apple Silicon macOS.")
        if subprocess.run(["pgrep", "-x", "llama-server"], stdout=subprocess.DEVNULL).returncode == 0:
            raise SystemExit("Quit the running llama-server before this comparison.")
        CACHE.mkdir(parents=True, exist_ok=True)
        model = asset(QWEN)
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(["tar", "-xzf", ROOT / "engine/llama-b12909-bin-macos-arm64.tar.gz", "-C", tmp], check=True)
            binary = Path(tmp) / "llama-b12909/llama-server"
            for name in (F16, Q8):
                vision(binary, model, asset(name))
