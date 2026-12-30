"""Local-only parts catalog and packed LDraw geometry service."""
import argparse
import csv
import gzip
import json
import os
import re
import socket
import subprocess
import sys
import webbrowser
import zipfile
from collections import defaultdict
from functools import lru_cache, partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import ProxyHandler, Request, build_opener, urlopen

SRC = Path(__file__).resolve().parent
CACHE = SRC.parent / "temp"
PORT = int(os.environ.get("SHAPE_TRAY_PORT", "8764"))
URL = f"http://127.0.0.1:{PORT}/"
DATA = {"complete.zip": "https://library.ldraw.org/library/updates/complete.zip"}
for table in ("colors", "inventory_parts"):
    DATA[f"{table}.csv.gz"] = f"https://cdn.rebrickable.com/media/downloads/{table}.csv.gz"

TRAITS = {
    "Round": r"round|circular|cylinder|disc|disk|dish|wheel|tyre|cone|ring",
    "Wedge-shaped": r"wedge|triangular|triangle",
    "Curved": r"curved|arch|bow|dome",
    "Rectangular": r"^(?:brick|plate|tile|baseplate) +\d+ x \d+(?:$| with )",
    "Sloped": r"slope|sloped|inclined|ramp",
    "Smooth": r"^tile\b|smooth",
    "Studded": r"stud(?:s|ded)?\b|^(?:brick|plate|baseplate) +\d+ x \d+$",
    "Textured": r"grille|grill|ribbed|tread|groove|knurl",
    "Has a hole": r"\bholes?\b|perforated",
    "Clip": r"\bclips?\b",
    "Hinge": r"hinge",
    "Axle": r"axle",
    "Pin": r"\bpins?\b",
}
FEATURED = "3001 2412b 3039 3941 3679 3068b 3023 4070 2431 3005 60481 87087 3794b 3700 3062b 3659 3034 2420 3040b 60478".split()

def rows(name):
    with gzip.open(CACHE / f"{name}.csv.gz", "rt", encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)

class Library:
    def __init__(self):
        self.zip = zipfile.ZipFile(CACHE / "complete.zip")
        self.names = {n.lower(): n for n in self.zip.namelist()}
        self.parts = {Path(n).stem: n for n in self.names if re.fullmatch(r"ldraw/parts/[^/]+\.dat", n)}
        target = CACHE / "catalog-v1.json"
        newest = max([Path(__file__).stat().st_mtime] + [(CACHE / f).stat().st_mtime for f in DATA])
        if not target.exists() or target.stat().st_mtime < newest:
            print("Indexing parts and inventory colors...", flush=True)
            target.with_suffix(".tmp").write_text(json.dumps(self.catalog(), separators=(",", ":")), encoding="utf-8")
            target.with_suffix(".tmp").replace(target)
        self.index = target.read_bytes()

    def read(self, name):
        return self.zip.read(self.names[name]).decode("utf-8-sig", "replace")

    def catalog(self):
        colors = {r["id"]: [r["name"], r["rgb"]] for r in rows("colors")
                  if r["id"] not in {"-1", "9999"}}
        observed = defaultdict(set)
        for r in rows("inventory_parts"):
            if r["part_num"] in self.parts and r["color_id"] in colors:
                observed[r["part_num"]].add(r["color_id"])
        parts = []
        for number, path in self.parts.items():
            raw = self.read(path)
            title = " ".join(raw.split("\n", 1)[0][2:].split())
            if title.startswith(("~", "_", "=")) or not re.search(r"^0 !LDRAW_ORG Part\b", raw, re.M):
                continue
            category = re.search(r"^0 !CATEGORY (.+)", raw, re.M)
            category = category[1].strip() if category else title.split()[0]
            shape = re.split(r" with .*?(?:Pattern|Sticker)", title, flags=re.I)[0]
            traits = [t for t, expression in TRAITS.items() if re.search(expression, shape, re.I)]
            parts.append(dict(id=number, name=title, category=category, traits=traits,
                              colors=sorted(observed[number])))
        rank = {n: i for i, n in enumerate(FEATURED)}
        parts.sort(key=lambda p: (rank.get(p["id"], len(rank)), p["name"], p["id"]))
        return dict(parts=parts, colors=colors)

    @lru_cache(maxsize=24)
    def model(self, number):
        pending = [(number + ".dat", self.parts[number])]
        seen = set()
        blocks = []
        while pending:
            key, path = pending.pop()
            if key in seen:
                continue
            seen.add(key)
            body = self.read(path).replace("\\", "/")
            blocks.append("0 FILE " + key + "\n" + body)
            for ref in re.findall(r"^1\s+\S+(?:[ \t]+\S+){12}[ \t]+([^\r\n]+)", body, re.M):
                ref = ref.strip().lower()
                for prefix in ("ldraw/p/", "ldraw/parts/", "ldraw/models/"):
                    if prefix + ref in self.names:
                        pending.append((ref, prefix + ref))
                        break
        return "\n".join(blocks).encode()

class Handler(SimpleHTTPRequestHandler):
    def log_request(self, code="-", size="-"):
        if not isinstance(code, int) or code >= 400:
            super().log_request(code, size)

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        if path == "/api/catalog":
            data, kind = self.server.library.index, "application/json"
        elif path.startswith("/api/model/"):
            number = path.removeprefix("/api/model/")
            if number not in self.server.library.parts:
                return self.send_error(404)
            data, kind = self.server.library.model(number), "text/plain"
        elif path == "/api/colors":
            data, kind = self.server.library.zip.read("ldraw/LDConfig.ldr"), "text/plain"
        elif path == "/api/credits":
            data, kind = self.server.library.zip.read("ldraw/CAreadme.txt"), "text/plain"
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except (ConnectionError, BrokenPipeError):
            pass

def launch():
    for base in ("ProgramFiles", "ProgramFiles(x86)", "LocalAppData"):
        firefox = Path(os.environ.get(base, "")) / "Mozilla Firefox/firefox.exe"
        if firefox.is_file():
            subprocess.Popen([str(firefox), URL])
            return
    webbrowser.open(URL)

class LocalServer(ThreadingHTTPServer):
    def server_bind(self):
        if os.name == "nt":
            # SO_REUSEADDR on Windows can give two processes the same listening port.
            self.allow_reuse_address = False
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

def open_server_console():
    import ctypes
    kernel = ctypes.windll.kernel32
    kernel.FreeConsole()
    if not kernel.AllocConsole():
        raise ctypes.WinError()
    kernel.SetConsoleTitleW("Shape Tray - Parts server")
    sys.stdout = open("CONOUT$", "w", encoding="utf-8", buffering=1)
    sys.stderr = sys.stdout

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--launcher-console", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    try:
        server = LocalServer(("127.0.0.1", PORT), partial(Handler, directory=str(SRC)))
    except OSError:
        local = build_opener(ProxyHandler({}))
        with local.open(URL + "api/catalog", timeout=120) as response:
            if b'"parts"' not in response.read(60):
                raise RuntimeError(f"Port {PORT} is already in use")
        if args.open:
            launch()
        sys.exit(0)
    if args.launcher_console and os.name == "nt":
        open_server_console()
    CACHE.mkdir(exist_ok=True)
    for file, remote in DATA.items():
        if not (CACHE / file).exists():
            print(f"Downloading {file}...", flush=True)
            tmp = CACHE / (file + ".download")
            request = Request(remote, headers={"User-Agent": "ShapeTray/1.0"})
            with urlopen(request, timeout=90) as response, tmp.open("wb") as stream:
                received = 0
                while chunk := response.read(1 << 20):
                    stream.write(chunk)
                    received += len(chunk)
                    if received // (8 << 20) != (received - len(chunk)) // (8 << 20):
                        print(f"  {received >> 20} MB received", flush=True)
                expected = response.headers.get("Content-Length")
                if expected and received != int(expected):
                    raise OSError(f"Incomplete download of {file}. Relaunch to retry.")
            tmp.replace(CACHE / file)
    server.library = Library()
    print(
        "\nShape Tray - Parts server is running\n\n"
        "This server reads parts from disk and sends them to your browser as you browse.\n\n"
        "Keep this window open while using Shape Tray.\n"
        f"Reopen Shape Tray at {URL}\n"
        "Close this window to stop the server.",
        flush=True,
    )
    if args.open:
        launch()
    server.serve_forever()
