# Shape Tray

Browse pictures of LDraw parts, even if you don’t know the part name or number. Use the checkboxes to find pieces by shape, surface, connection type or color. Select a piece to rotate it and see the underside, then save it to your shortlist. You can download your shortlist as a spreadsheet or a 3D model.

**Platform support:** The ready-to-run download is for Windows x64. On macOS or Linux, you can try running Shape Tray from source with Python 3.10 or newer. Those platforms haven’t been tested yet.

![Shape Tray showing large blue part previews and shape filters](docs/shape-tray.png)

## Start on Windows

[Download the Windows x64 ZIP from GitHub Releases](https://github.com/tank-t-bird/shape-tray/releases/latest/download/Shape-Tray-Windows-x64.zip)

> **First time opening Shape Tray on Windows?** I haven’t digitally signed `Open Shape Tray.exe`, so Windows may show **“Windows protected your PC.”** Select **More info** to check the app name. If it’s `Open Shape Tray.exe`, you got the ZIP from the [official GitHub release](https://github.com/tank-t-bird/shape-tray/releases/latest), and you trust the download, select **Run anyway**.
>
> If **Run anyway** isn’t available or your antivirus reports a threat, stop there and leave your security settings on.

For the portable Windows x64 build, extract **Shape-Tray-Windows-x64.zip** to a writable folder and double-click **Open Shape Tray.exe**. A private Python runtime is included. Keep the console open while browsing and close it to stop the server.

On first launch, Shape Tray downloads the official LDraw archive and two Rebrickable tables into the extracted folder's temp directory, then indexes the parts. Allow an internet connection, a few minutes, and at least 250 MB of free disk space. Subsequent launches reuse this data and work offline. If a download is interrupted, launch again to retry.

Shape Tray opens in your browser at http://127.0.0.1:8764/.

If you close the browser, launch Shape Tray again to reopen it using the same parts server. Its console shows the local address and stays open until you close it.

## Run from source

Install Python 3.10 or newer. From the project directory run:

~~~sh
python src/server.py --open
~~~

Windows users with Python on PATH can also double-click **Open Parts Browser.cmd**. The application uses the Python standard library and bundled JavaScript modules. To build the Windows ZIP from a Git checkout on Windows x64, run:

~~~sh
python tools/build_windows.py
~~~

The build uses the Windows .NET Framework C# compiler and writes the ZIP to output/.

## Browse and export

- Tick any combination of filters. Selections within a group match any selected value, and each selected group must match.
- Adjust thumbnail size or preview color. Checking an **Available in** color adds a preview swatch.
- Open a card and drag or use the arrow keys to rotate. Choose an optional shortlist color and click **Save to shortlist**. The shortlist stays in the current browser profile.
- Open **Shortlist** to download CSV, packed LDraw MPD or GLB. Each download includes all saved parts. Geometry exports arrange them side by side. Saved colors specify RGB appearance.

Shape and feature tags are inferred from descriptions. Production colors come from exact part-number matches in inventories. An empty match means color coverage is unknown. Texture-map decorations may be incomplete.

## Credits and license

Shape Tray code is MIT licensed, copyright 2026 tank-t-bird. The bundled renderer, runtime and downloaded datasets have their own notices. [Project license](LICENSE) · [Third-party credits](THIRD-PARTY.md)
