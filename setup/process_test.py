import importlib.util
import os
from pathlib import Path
import signal
import subprocess
import sys

path = Path(__file__).with_name("section5.py")
spec = importlib.util.spec_from_file_location("section5", path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
for ignore in (False, True):
    action = "signal.signal(signal.SIGTERM, signal.SIG_IGN)" if ignore else "pass"
    script = f"import signal,time; {action}; print('ready',flush=True); time.sleep(60)"
    with subprocess.Popen([sys.executable, "-c", script], stdout=subprocess.PIPE, text=True) as proc:
        try:
            assert proc.stdout.readline().strip() == "ready"
            usage = module.stop_server(proc, grace_seconds=0.15)
            expected = signal.SIGKILL if ignore else signal.SIGTERM
            assert proc.returncode == -expected and usage.ru_maxrss > 0
            assert module.stop_server(proc) is None
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
print("PASS graceful exit, forced exit, peak RSS capture and already-reaped child")
