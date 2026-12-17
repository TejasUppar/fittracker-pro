#!/usr/bin/env python3
"""
Muscle Tracker — Cross-Platform Desktop App Launcher
Works on Windows, macOS, and Linux.
Opens Muscle Tracker in a dedicated standalone app window (no browser tabs/URL bar).
"""
import os
import platform
import shutil
import subprocess
import webbrowser

APP_URL = "https://tejasuppar.github.io/fittracker-pro/"


def find_browser():
    system = platform.system()
    candidates = []
    if system == "Windows":
        candidates = [
            os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
            os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
            os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(r"%LocalAppData%\Google\Chrome\Application\chrome.exe"),
            os.path.expandvars(r"%LocalAppData%\BraveSoftware\Brave-Browser\Application\brave.exe"),
        ]
    elif system == "Darwin":  # macOS
        candidates = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        ]
    else:  # Linux
        for name in ["google-chrome", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"]:
            path = shutil.which(name)
            if path:
                candidates.append(path)

    for path in candidates:
        if path and os.path.exists(path):
            return path
    return None


def main():
    try:
        import webview  # Optional native WebView if installed
        webview.create_window("Muscle Tracker", APP_URL, width=1200, height=820, min_size=(380, 640))
        webview.start()
        return
    except ImportError:
        pass

    browser = find_browser()
    if browser:
        subprocess.Popen([browser, f"--app={APP_URL}", "--window-size=1200,820"])
    else:
        webbrowser.open(APP_URL)


if __name__ == "__main__":
    main()
