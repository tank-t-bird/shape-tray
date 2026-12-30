from pathlib import Path
import json, os, socket, subprocess, tempfile, time, zipfile
from urllib.request import build_opener, ProxyHandler

root = Path(tempfile.mkdtemp(prefix="portable-check-",dir="temp")).resolve()
with zipfile.ZipFile("output/Shape-Tray-Windows-x64.zip") as z:
    assert not any(n.startswith(("temp/","output/",".git/")) or n.endswith((".csv.gz","complete.zip")) for n in z.namelist())
    assert {"LICENSE","src/vendor/LICENSE","runtime/LICENSE.txt","Open Shape Tray.exe"} <= set(z.namelist())
    z.extractall(root)
with socket.socket() as s:
    s.bind(("127.0.0.1",0)); port=s.getsockname()[1]
env=dict(os.environ, PATH=str(Path(os.environ["SystemRoot"])/"System32"), SHAPE_TRAY_PORT=str(port))
api=build_opener(ProxyHandler({}))
def run(offline):
    if offline:
        env.update(https_proxy="http://127.0.0.1:1",http_proxy="http://127.0.0.1:1")
    log=root/("offline.log" if offline else "first.log")
    with log.open("w") as stream:
        proc=subprocess.Popen([root/"Open Shape Tray.exe","--serve-only"],cwd=root,env=env,stdin=subprocess.DEVNULL,stdout=stream,stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW)
        try:
            for i in range(180):
                if proc.poll() is not None: raise RuntimeError(log.read_text(errors="replace"))
                try:
                    with api.open(f"http://127.0.0.1:{port}/api/catalog",timeout=1) as r: rows=json.load(r)["parts"]
                    break
                except OSError: time.sleep(.5)
            else: raise TimeoutError(log.read_text(errors="replace")[-1200:])
            assert len(rows)>1000 and any(p["id"]=="3001" and p["colors"] for p in rows)
            subprocess.run([root/"Open Shape Tray.exe","--serve-only"], cwd=root, env=env,
                           stdin=subprocess.DEVNULL, check=True, timeout=10)
            assert proc.poll() is None, "Relaunch displaced the original server"
            with api.open(f"http://127.0.0.1:{port}/api/model/3001") as r: assert b"0 FILE 3001.dat" in r.read()
            print(("Offline restart" if offline else "Clean first launch"),len(rows),"parts",flush=True)
        finally:
            if proc.poll() is None:
                subprocess.run(["taskkill","/t","/f","/pid",str(proc.pid)],stdout=subprocess.DEVNULL,check=True)
run(False)
run(True)
