"""Build the portable Windows x64 ZIP using the classic .NET Framework compiler."""
import hashlib
import os
import shutil
from pathlib import Path
import subprocess
import tempfile
from urllib.request import urlretrieve
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
VERSION = "3.13.15"
SHA256 = "d1f04d990aee1253d8569e8e5104e30fa9f5fa830899f14843448872d936a2cf"
runtime = f"python-{VERSION}-embed-amd64.zip"
cache = ROOT / "temp"
output = ROOT / "output"
for folder in (cache, output):
    folder.mkdir(exist_ok=True)

with tempfile.TemporaryDirectory(dir=cache) as tmp:
    work = Path(tmp)
    archive = cache / runtime
    if not archive.exists():
        download = work / runtime
        urlretrieve(f"https://www.python.org/ftp/python/{VERSION}/{runtime}", download)
        if hashlib.sha256(download.read_bytes()).hexdigest() != SHA256:
            raise ValueError("Downloaded Python runtime checksum mismatch")
        download.replace(archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA256:
        raise ValueError(f"Runtime checksum mismatch in {archive}")
    exe = work / "Open Shape Tray.exe"
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run([compiler, "/nologo", "/target:winexe", "/platform:x64", "/optimize+", f"/out:{exe}",
                    f"/win32icon:{ROOT / 'assets/shape-tray.ico'}", ROOT / "tools/ShapeTray.cs"], check=True)
    package = work / "Shape-Tray-Windows-x64.zip"
    with ZipFile(package, "w", ZIP_DEFLATED) as bundle, ZipFile(archive) as python:
        bundle.write(exe, exe.name)
        for name in python.namelist():
            bundle.writestr("runtime/" + name, python.read(name))
        for name in ("README.md", "LICENSE", "THIRD-PARTY.md", "docs/shape-tray.png"):
            bundle.write(ROOT / name, name)
        # Only tracked application files belong in a distributable build.
        files = subprocess.check_output(["git", "ls-files", "-z", "--", "src"], cwd=ROOT)
        sources = [p.decode() for p in files.split(b"\0") if p]
        if "src/server.py" not in sources:
            raise RuntimeError("Build from a Git checkout containing Shape Tray")
        for name in sources:
            bundle.write(ROOT / name, name)
    # Create the public artifact in output so it inherits the user's directory permissions.
    partial = output / (work.name + ".partial")
    try:
        shutil.copyfile(package, partial)
        partial.replace(output / package.name)
    finally:
        partial.unlink(missing_ok=True)
    print(output / package.name)
