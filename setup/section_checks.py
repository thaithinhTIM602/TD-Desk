"""Run explicit TD Desk verification workloads. All inference uses loopback."""
import argparse
import contextlib
import hashlib
import json
import math
import os
import platform
import re
import secrets
import socket
import statistics
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

from section5 import verify

ROOT = Path(__file__).resolve().parents[1]
BOOK = not (ROOT / "Open TD Desk Mini.command").exists()
KIT = "TD Desk" if BOOK else "TD Desk Mini"
CATALOG = json.loads((ROOT / "setup/model-catalog.json").read_text())
BANK = json.loads((ROOT / "setup/economics.json").read_text())
ENGINE_HASH = "13b33f7ce475c97b9030c3873a8d1d0bbbfee70544ea2d177395fb962edddd73"
REPORTS = Path.home() / "Library/Application Support" / KIT / "Verification"
PROMPTS = [
    "Explain opportunity cost to a student with one simple example.",
    "Derive equilibrium price for Qd=120-2P and Qs=20+3P.",
    "Compare a price floor and a price ceiling in two sentences.",
    "Calculate RevPAR for 120 rooms, 75 percent occupancy and ADR 200.",
    "Explain the difference between nominal and real output.",
    "Explain why more tourist arrivals may coexist with less total spending.",
    "Explain how an indirect tourism effect differs from an induced effect.",
    "Explain diminishing marginal utility with a food example.",
    "Explain how a per-unit tax creates a wedge between buyer and seller prices.",
    "Explain the difference between average and marginal cost.",
]


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def record(kind, data):
    REPORTS.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=REPORTS, prefix=kind+"-", suffix=".tmp",
                                     delete=False) as report:
        tmp = Path(report.name)
        try:
            json.dump(data, report, indent=2)
            report.flush()
        except BaseException:
            tmp.unlink(missing_ok=True)
            raise
    final = tmp.with_suffix(".json")
    try:
        os.replace(tmp, final)
    finally:
        tmp.unlink(missing_ok=True)
    print(final, flush=True)




class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("Unexpected redirect from local engine")


opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())


def request(address, token, route, payload=None, binary=False, timeout=240):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(address + route, data, {"Authorization": "Bearer " + token,
                                                        "Content-Type": "application/json"})
    with opener.open(req, timeout=timeout) as response:
        return (response.read(), response.headers) if binary else json.load(response)


def session():
    info = urlsplit((Path.home() / "Library/Application Support" / KIT / "current-session").read_text().strip())
    if info.scheme != "http" or info.hostname != "127.0.0.1" or not info.port:
        raise ValueError("Expected the running TD Desk loopback session")
    return "http://127.0.0.1:" + str(info.port), parse_qs(info.fragment)["key"][0]


def complete(address, token, model, prompt, limit):
    body = {"model": model, "messages": [{"role": "user", "content": prompt}], "max_tokens": limit,
            "cache_prompt": False, "temperature": 0, "seed": 42, "stream": False,
            "chat_template_kwargs": {"enable_thinking": False}}
    start = time.monotonic()
    result = request(address, token, "/v1/chat/completions", body)
    choice = result["choices"][0]
    return {"output": choice["message"]["content"], "finish": choice["finish_reason"],
            "seconds": time.monotonic()-start, "timings": result.get("timings", {})}


def correct(row, output):
    if not isinstance(output, str):
        return False
    text = output.strip()
    if re.fullmatch(r"[-+]?(?:\d+\.\d+|\.\d+)\.", text):
        text = text[:-1]
    return bool(re.fullmatch(r"[-+]?(?:\d+\.?\d*|\.\d+)", text)) and abs(float(text)-row["answer"])<1e-8


def regression():
    address, token = session()
    result = complete(address,token,"td-desk","Reply only OK.",16)
    if not result["output"].strip():
        raise RuntimeError("Default chat produced no visible reply")
    budgets = request(address,token,"/desk/studio/reasoning-budgets")
    gpu = request(address,token,"/desk/studio/gpu-offload")["report"]
    print(gpu, budgets)
    if (budgets.get("quick"),budgets.get("deep")) != (224,1536):
        raise ValueError("Unexpected reasoning budgets")
    if not re.search(r"GPU offload: [1-9][0-9]*/[1-9][0-9]* layers",gpu):
        raise RuntimeError("Positive GPU offload has not been confirmed")
    if budgets.get("context") not in (8192,16384):
        raise ValueError("Unexpected active context")
    result = request(address,token,"/v1/rerank",{"model":"td-rerank","query":"room revenue per available room",
                    "documents":["Hotel RevPAR measures room revenue per available room.","A bicycle has two wheels."],"top_n":2})
    ranked = result.get("results",[])
    if len(ranked)!=2 or ranked[0].get("index")!=0:
        raise RuntimeError("Reranker did not rank the relevant passage first")
    print("PASS budgets, active context, GPU offload and reranker smoke test")


def economics():
    address, token = session()
    tiers = {"td-desk","td-fast","td-light","td-quality","td-gemma12","td-inkling","td-bonsai"}
    models = sorted({m["id"] for m in request(address, token, "/v1/models")["data"]} & tiers)
    if "td-desk" not in models:
        raise RuntimeError("The default chat tier is unavailable")
    failed = False
    for model in models:
        results = []
        for row in BANK:
            try:
                reply = complete(address, token, model, row["question"]+" Return only the number, without units.", 64)
                reply["pass"] = correct(row, reply["output"]) and reply["finish"] == "stop"
            except Exception as exc:
                reply = {"error": str(exc), "pass": False}
                failed = True
            results.append(dict(row, **reply))
            if "error" in reply:
                break
        rates = []
        for result in results:
            timings = result.get("timings")
            rate = timings.get("predicted_per_second") if isinstance(timings, dict) else None
            if type(rate) in (float, int) and 0 < rate < math.inf:
                rates.append(rate)
            elif isinstance(timings, dict) and "predicted_per_second" in timings:
                result["timings"] = {**timings, "predicted_per_second": None}
        times = [r["seconds"] for r in results if "seconds" in r]
        score = sum(r["pass"] for r in results)
        summary = {"tier":model, "correct":score, "out_of":len(BANK), "answered":len(times),
                   "median_seconds":statistics.median(times) if times else None,
                   "median_decode_tokens_per_second":statistics.median(rates) if rates else None}
        print(json.dumps(summary))
        record("economics-"+model, dict(summary, rows=results))
    if failed:
        raise RuntimeError("Incomplete tier runs are identified in the reports")


@contextlib.contextmanager
def server(engine, target, extra):
    token = secrets.token_hex(24)
    with tempfile.TemporaryDirectory() as tmp:
        key = Path(tmp)/"key"
        key.write_text(token)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1",0))
            port = sock.getsockname()[1]
        addr = f"http://127.0.0.1:{port}"
        args = [engine, "--offline", "--host","127.0.0.1","--port",str(port),"--api-key-file",key,
                "-m", target, "--alias","trial", "-c","4096","-b","256","-ub","128",
                "-ngl","999","--parallel","1","--no-warmup",*extra]
        REPORTS.mkdir(parents=True,exist_ok=True)
        with tempfile.NamedTemporaryFile(mode="w",prefix="engine-",suffix=".log",dir=REPORTS,delete=False) as log:
            print("Engine log",log.name,flush=True)
            proc = subprocess.Popen(args,stdout=log,stderr=log)
            try:
                for _ in range(300):
                    if proc.poll() is not None:
                        raise RuntimeError("Model or engine startup failed. See "+log.name)
                    try:
                        if request(addr,token,"/health",timeout=1).get("status")=="ok":
                            break
                    except OSError:
                        pass
                    time.sleep(1)
                else:
                    raise TimeoutError("Engine startup timed out")
                yield addr,token
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(15)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()


def checked_asset(row):
    path = ROOT/"models"/row["name"]
    verify(path,row["size"],row["sha256"])
    return path


def trial(mode, candidate):
    if subprocess.run(["pgrep","-x","llama-server"],stdout=subprocess.DEVNULL).returncode==0:
        raise RuntimeError("Quit TD Desk and any other llama-server before comparing engines")
    target = checked_asset(CATALOG[0])
    bundled = Path(subprocess.check_output([ROOT/"engine/desk-web-mac-arm64","-kit",ROOT,"-prepare-mac-runtime"],text=True).strip())
    runs = [(bundled,[])]
    evidence = {"host":platform.platform(),"model":target.name,"model_sha256":CATALOG[0]["sha256"],
                "flags":"context 4096, batch 256, ubatch 128, all GPU layers, one slot, seed 42, max 96 tokens"}
    if mode=="spec":
        if BOOK:
            draft = ROOT/"models/Qwen3.5-0.8B-Q4_K_M.gguf"
            verify(draft,532517120,"bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517")
        else:
            draft = checked_asset(json.loads((ROOT/"engine/fast-model.json").read_text())[0])
        help_text = subprocess.check_output([bundled,"--help"],stderr=subprocess.STDOUT,text=True)
        if any(x not in help_text for x in ("--spec-type","draft-simple","--spec-draft-model")):
            raise RuntimeError("Bundled engine lacks the required draft-model options")
        evidence.update(draft=draft.name,draft_sha256=digest(draft))
        runs.append((bundled,["--spec-type","draft-simple","--spec-draft-model",str(draft),"--spec-draft-n-max","4"]))
    else:
        if not candidate:
            raise ValueError("Provide the candidate llama-server path after release")
        runs.append((Path(candidate).resolve(),[]))
    rounds = []
    try:
        for i in (0,1,1,0):
            exe, options = runs[i]
            with tempfile.TemporaryDirectory() as checks:
                subprocess.run(["/bin/zsh","-fc",
                                'source "$1"; td_engine_compatible "$2" "$3"', "verify-engine",
                                ROOT/"setup/chat-engine.zsh",exe,checks],check=True)
                version = (Path(checks)/"version.log").read_text()
            sample = {"variant":i,"path":str(exe),"executable_sha256":digest(exe),"version":version,"rows":[]}
            rounds.append(sample)
            with server(exe,target,options) as (addr,token):
                complete(addr,token,"trial","Reply only OK",12)
                for prompt in PROMPTS:
                    sample["rows"].append(dict(prompt=prompt,**complete(addr,token,"trial",prompt,96)))
        a,b,c,d = [r["rows"] for r in rounds]
        evidence["exact_output_matches_out_of_20"] = sum(x["output"]==y["output"] and x["finish"]==y["finish"]
                for x,y in list(zip(a,b))+list(zip(d,c)))
        medians = [statistics.median(r["seconds"] for r in rows) for rows in (a+d,b+c)]
        evidence.update(median_seconds=medians,baseline_over_candidate_speedup=medians[0]/medians[1])
        if mode=="spec":
            proposed=sum(r["timings"].get("draft_n",0) for r in b+c)
            accepted=sum(r["timings"].get("draft_n_accepted",0) for r in b+c)
            evidence.update(proposed_tokens=proposed,accepted_tokens=accepted)
            if proposed<=0 or accepted<=0:
                raise RuntimeError("No positive draft acceptance confirmed in response timings")
        print(json.dumps(evidence,indent=2))
    except Exception as exc:
        evidence["error"]=str(exc)
        raise
    finally:
        record(mode,dict(evidence,rounds=rounds))


def image():
    for row in CATALOG:
        if row["group"]=="image":
            checked_asset(row)
    address, token = session()
    complete(address,token,"td-desk","Reply only OK",16)
    data, headers = request(address,token,"/desk/studio/image",{"prompt":"A red apple on a white plate","shape":"square"},binary=True,timeout=900)
    if headers.get("X-TD-Chat-State")!="unloaded-before-render" or data[:8]!=b"\x89PNG\r\n\x1a\n":
        raise ValueError("Expected the confirmed unload and a PNG render")
    print("PASS chat unloaded before FLUX render",len(data),"bytes")


def offline():
    assets = {"sd-metal.zip":"5a68c9d8b5158d5089fc99b2cd989431ecf3d67b9fa6659d716c6d7abd946c95",
              "whisper-mac-arm64.tar.gz":"905b23ee2026e9887db8e5f69d39b7e2d3b6b4104c79eb430d59a0bba442dee8",
              "llama-b12909-bin-macos-arm64.tar.gz":ENGINE_HASH}
    for name,h in assets.items():
        if digest(ROOT/"engine"/name)!=h: raise ValueError("Checksum mismatch: "+name)
    if len(BANK)!=30 or len({r["question"] for r in BANK})!=30 or len(set(PROMPTS))!=10:
        raise ValueError("Invalid benchmark inputs")
    for row in BANK:
        if not correct(row,str(row["answer"])) or correct(row,str(row["answer"]+1)):
            raise ValueError("Invalid scorer")
    print("PASS engine archives, benchmark inputs and numeric scoring")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode",choices=["offline","regression","economics","image","spec","release"])
    parser.add_argument("candidate",nargs="?")
    args=parser.parse_args()
    if args.mode=="offline": offline()
    elif args.mode=="regression": regression()
    elif args.mode=="economics": economics()
    elif args.mode=="image": image()
    else: trial(args.mode,args.candidate)
