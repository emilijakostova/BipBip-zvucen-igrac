"""Start the game and open it in a browser window.

    python run.py            only this computer can open the game
    python run.py --phone    phones on the same Wi-Fi can open it too
"""
import os
import shutil
import socket
import subprocess
import sys
import urllib.request
import webbrowser
from pathlib import Path

PORT = 8765
FRONTEND = Path(__file__).parent.parent / "frontend"
# Used only for the game, so the person's own browser and its settings stay as they are.
PROFILE = Path(__file__).parent / "data" / "browser"
BROWSERS = [
    "Google/Chrome/Application/chrome.exe",
    "Microsoft/Edge/Application/msedge.exe",
]


def reserve_port(host):
    """Take the port before the server is ready, so the browser can already connect."""
    listener = socket.socket()
    # On Windows two programs could otherwise share one port.
    if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    try:
        listener.bind((host, PORT))
    except OSError:
        listener.close()
        return None
    listener.listen(128)
    return listener


def page_exists(url):
    try:
        with urllib.request.urlopen(url, timeout=3) as response:
            return response.status == 200
    except OSError:
        return False


def local_address():
    """This computer's address in the local network. Nothing is sent."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect(("192.0.2.1", 80))
        return probe.getsockname()[0]


def build_if_changed():
    """Building takes a few seconds, so it is skipped when nothing changed."""
    built = FRONTEND / "dist" / "index.html"
    sources = [FRONTEND / "index.html", FRONTEND / "package.json", FRONTEND / "vite.config.js"]
    for folder in ("src", "public"):
        sources += [path for path in (FRONTEND / folder).rglob("*") if path.is_file()]
    if built.exists() and built.stat().st_mtime >= max(path.stat().st_mtime for path in sources):
        return
    subprocess.run([shutil.which("npm"), "run", "build"], cwd=FRONTEND, check=True)


def find_browser():
    for root in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
        for browser in BROWSERS:
            path = Path(os.environ.get(root, "")) / browser
            if path.is_file():
                return path
    return None


def open_game(url):
    """Open a window that may speak at once, without waiting for a click."""
    browser = find_browser()
    if browser is None:
        webbrowser.open(url)
        return
    subprocess.Popen([
        str(browser),
        f"--app={url}",
        f"--user-data-dir={PROFILE}",
        "--autoplay-policy=no-user-gesture-required",
        "--no-first-run",
        "--no-default-browser-check",
        "--start-maximized",
    ])


def main():
    phone = "--phone" in sys.argv
    url = f"http://127.0.0.1:{PORT}"
    page = f"{url}/telefon" if phone else url
    show = webbrowser.open if phone else open_game

    build_if_changed()
    listener = reserve_port("0.0.0.0" if phone else "127.0.0.1")
    if listener is None:
        if page_exists(page):
            show(page)
            return 0
        print("Igrata vekje raboti na drug nachin. Zatvori go drugiot crn prozorec i probaj pak.")
        return 1

    # The browser starts at the same time as the server and waits for it.
    show(page)
    print("Igrata raboti. Ne go zatvoraj ovoj prozorec dodeka igrash.", flush=True)

    # Imported here, because loading these takes about a second.
    import uvicorn

    from main import app

    if phone:
        from phone import add_phone_page

        address = f"http://{local_address()}:{PORT}"
        add_phone_page(app, address)
        print(f"Adresa za telefon: {address}", flush=True)
    uvicorn.Server(uvicorn.Config(app, log_level="warning")).run(sockets=[listener])
    return 0


if __name__ == "__main__":
    sys.exit(main())
