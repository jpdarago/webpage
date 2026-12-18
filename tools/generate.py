"""Preview with python3 tools/generate.py. Use --submit for one paid batch."""
import argparse
import getpass
import json
import os
from pathlib import Path
import shutil
import sys
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
JOBS = json.loads((HERE / "fal-assets.json").read_text())
STATE = HERE / ".fal"
QUEUE = "https://queue.fal.run/"
PRICES = {"fal-ai/stable-audio-25/text-to-audio": 20, "fal-ai/meshy/v6/text-to-3d": 120}


def api(key, url, payload=None):
    if not url.startswith(QUEUE):
        raise ValueError("Unexpected fal queue URL")
    req = Request(url, data=json.dumps(payload).encode() if payload else None,
                  headers={"Content-Type": "application/json"})
    req.add_unredirected_header("Authorization", "Key " + key)
    with urlopen(req, timeout=60) as response:
        return json.load(response)


def submit_once(key, name, job):
    record = STATE / (name + ".json")
    if record.exists():
        return json.loads(record.read_text())
    # Keep the marker even if the POST times out. It may already be billable.
    marker = STATE / (name + ".pending")
    if marker.exists():
        raise SystemExit(f"Check fal history for {name} before retrying. Submission uncertain.")
    marker.touch(exist_ok=False)
    try:
        result = api(key, QUEUE + job["model"], job["input"])
    except HTTPError as error:
        if error.code in (401, 403):
            marker.unlink()
        raise
    record.write_text(json.dumps({k: result[k] for k in ("request_id", "status_url", "response_url")}))
    marker.unlink()
    return result


def download(name, result):
    field = result["model_glb" if name.endswith(".glb") else "audio"]
    url = field if isinstance(field, str) else field["url"]
    if urlsplit(url).scheme != "https":
        raise ValueError("Expected HTTPS media URL")
    temp = STATE / (name + ".part")
    with urlopen(url, timeout=120) as source, temp.open("wb") as dest:
        shutil.copyfileobj(source, dest)
    with temp.open("rb") as f:
        header = f.read(12)
    valid = (header.startswith(b"glTF") if name.endswith(".glb")
             else header.startswith(b"RIFF") and header[8:] == b"WAVE")
    if not valid:
        raise ValueError(f"Unexpected format for {name}. Check {temp} before publishing.")
    temp.replace(STATE / name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--submit", action="store_true")
    args = parser.parse_args()
    total = 0
    for name, job in JOBS.items():
        cost = PRICES[job["model"]]
        if job["model"] == "fal-ai/meshy/v6/text-to-3d" and job["input"].get("mode") == "preview":
            cost = 80
        if any((STATE / (name + suffix)).exists() for suffix in ("", ".json", ".pending")):
            print(name, "already tracked")
        else:
            print(name, f"estimated ${cost/100:.2f}")
            total += cost
    print(f"Estimated new charges: ${total/100:.2f}")
    if not args.submit or all((STATE / name).exists() for name in JOBS):
        return
    key = os.environ.get("FAL_KEY")
    if not key and sys.stdin.isatty():
        key = getpass.getpass("fal API key (hidden, not saved): ").strip()
    if not key:
        raise SystemExit("No key supplied.")
    STATE.mkdir(mode=0o700, exist_ok=True)
    pending = {}
    for name, job in JOBS.items():
        if not (STATE / name).exists():
            pending[name] = submit_once(key, name, job)
            print(name, pending[name]["request_id"], flush=True)
    deadline = time.monotonic() + 1800
    while pending:
        for name, request in list(pending.items()):
            status = api(key, request["status_url"])["status"]
            if status == "COMPLETED":
                download(name, api(key, request["response_url"]))
                print("Saved", STATE / name, flush=True)
                del pending[name]
            elif status not in ("IN_QUEUE", "IN_PROGRESS"):
                raise SystemExit(f"{name}: {status}")
        if time.monotonic() > deadline and pending:
            raise SystemExit("Still processing. Run again with --submit to resume.")
        if pending:
            time.sleep(5)


if __name__ == "__main__":
    main()
