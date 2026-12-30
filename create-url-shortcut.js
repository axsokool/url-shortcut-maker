const fs = require("fs");
const path = require("path");
const https = require("https");
const { spawn, execFile } = require("child_process");
const { app, BrowserWindow, ipcMain, clipboard, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");

// Packaged: argv = [exe, folder?]. Dev (electron .): argv = [electron, app, folder?].
const cliArgs = process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => !a.startsWith("--"));
let targetFolder = cliArgs[0];
if (!targetFolder || !fs.existsSync(targetFolder)) {
    const cwd = process.cwd();
    const exeDir = path.dirname(process.execPath);
    targetFolder = (cwd && cwd !== exeDir && !/system32/i.test(cwd))
        ? cwd
        : path.join(require("os").homedir(), "Desktop");
}

function createUrlFile(name, url) {
    const filePath = path.join(targetFolder, `${name}.url`);
    const content = `[InternetShortcut]\nURL=${url}\n`;
    fs.writeFile(filePath, content, (err) => {
        if (err) console.error("Error writing file:", err);
    });
}

// --- Media download tools (yt-dlp + ffmpeg), fetched on first use ---------
const toolsDir = () => path.join(app.getPath("userData"), "tools");
const ytDlpPath = () => path.join(toolsDir(), "yt-dlp.exe");
const ffmpegPath = () => path.join(toolsDir(), "ffmpeg.exe");
const denoPath = () => path.join(toolsDir(), "deno.exe");

function downloadFile(url, dest, onProgress) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, { headers: { "User-Agent": "url-shortcut-maker" } }, (res) => {
            if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
                res.resume();
                downloadFile(res.headers.location, dest, onProgress).then(resolve, reject);
                return;
            }
            if (res.statusCode !== 200) {
                res.resume();
                reject(new Error(`Download failed (HTTP ${res.statusCode}) for ${url}`));
                return;
            }
            const total = parseInt(res.headers["content-length"] || "0", 10);
            let done = 0;
            const out = fs.createWriteStream(dest);
            res.on("data", (chunk) => {
                done += chunk.length;
                if (onProgress && total) onProgress(Math.round((done / total) * 100));
            });
            res.pipe(out);
            out.on("finish", () => out.close(resolve));
            out.on("error", reject);
        });
        req.on("error", reject);
    });
}

function run(cmd, args) {
    return new Promise((resolve, reject) => {
        execFile(cmd, args, { windowsHide: true }, (err, stdout, stderr) => {
            if (err) reject(new Error(stderr || err.message));
            else resolve(stdout);
        });
    });
}

function findFile(dir, name) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            const found = findFile(p, name);
            if (found) return found;
        } else if (entry.name.toLowerCase() === name) return p;
    }
    return null;
}

async function ensureTools(sendStatus) {
    fs.mkdirSync(toolsDir(), { recursive: true });

    if (!fs.existsSync(ytDlpPath())) {
        sendStatus("First-time setup: downloading yt-dlp…");
        await downloadFile(
            "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe",
            ytDlpPath(),
            (pct) => sendStatus(`First-time setup: downloading yt-dlp… ${pct}%`)
        );
    } else {
        // Keep yt-dlp fresh; sites change and old versions break. Non-fatal.
        run(ytDlpPath(), ["-U"]).catch(() => {});
    }

    if (!fs.existsSync(denoPath())) {
        sendStatus("First-time setup: downloading deno (YouTube helper)…");
        const zip = path.join(toolsDir(), "deno.zip");
        await downloadFile(
            "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip",
            zip,
            (pct) => sendStatus(`First-time setup: downloading deno… ${pct}%`)
        );
        await run("powershell.exe", [
            "-NoProfile", "-Command",
            `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${toolsDir()}' -Force`
        ]);
        fs.rmSync(zip, { force: true });
    }

    if (!fs.existsSync(ffmpegPath())) {
        sendStatus("First-time setup: downloading ffmpeg…");
        const zip = path.join(toolsDir(), "ffmpeg.zip");
        await downloadFile(
            "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip",
            zip,
            (pct) => sendStatus(`First-time setup: downloading ffmpeg… ${pct}%`)
        );
        sendStatus("First-time setup: unpacking ffmpeg…");
        await run("powershell.exe", [
            "-NoProfile", "-Command",
            `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${toolsDir()}' -Force`
        ]);
        const found = findFile(toolsDir(), "ffmpeg.exe");
        if (!found) throw new Error("ffmpeg.exe not found after unpacking");
        if (found !== ffmpegPath()) fs.copyFileSync(found, ffmpegPath());
        fs.rmSync(zip, { force: true });
    }
}

function sanitize(name) {
    return name.replace(/[\\/:*?"<>|]/g, "").trim();
}

async function downloadMedia(format, name, url, sendStatus) {
    await ensureTools(sendStatus);
    const base = name ? sanitize(name) : "%(title)s";
    const template = path.join(targetFolder, `${base}.%(ext)s`);
    const args = format === "mp3"
        ? ["-x", "--audio-format", "mp3", "--audio-quality", "0"]
        : ["-f", "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b", "--merge-output-format", "mp4"];
    args.push("--ffmpeg-location", toolsDir(), "--js-runtimes", `deno:${denoPath()}`,
              "--remote-components", "ejs:github", "--no-playlist", "--newline",
              "-o", template, url);

    sendStatus(`Downloading ${format.toUpperCase()}…`);
    await new Promise((resolve, reject) => {
        const proc = spawn(ytDlpPath(), args, { windowsHide: true });
        let stderr = "";
        proc.stdout.on("data", (data) => {
            const m = String(data).match(/\[download\]\s+([\d.]+)%/);
            if (m) sendStatus(`Downloading ${format.toUpperCase()}… ${Math.round(parseFloat(m[1]))}%`);
            else if (String(data).includes("[ExtractAudio]") || String(data).includes("[Merger]"))
                sendStatus(`Converting to ${format.toUpperCase()}…`);
        });
        proc.stderr.on("data", (data) => { stderr += data; });
        proc.on("error", reject);
        proc.on("close", (code) => {
            if (code === 0) resolve();
            else reject(new Error(stderr.trim().split("\n").slice(-3).join(" ") || `yt-dlp exited with code ${code}`));
        });
    });
    sendStatus(`Done — saved to ${targetFolder}`);
}

function createWindow() {
    const win = new BrowserWindow({
        width: 420,
        height: 285,
        webPreferences: { nodeIntegration: true, contextIsolation: false },
        resizable: false
    });

    const html = `
        <html>
        <body style="font-family: sans-serif; display: flex; flex-direction: column; align-items: center; padding: 10px; margin: 0; overflow: hidden; background: #0a0f0a; color: #d7ffd7;">
            <h3 style="margin: 5px 0; color: #3dff6e;">Create URL Shortcut</h3>
            <input id="name" placeholder="Name (optional for downloads)" style="width: 90%; margin: 3px 0; background: #122112; color: #eaffea; border: 1px solid #2e7d32; border-radius: 4px; padding: 4px;" />
            <div style="display: flex; align-items: center; width: 90%; margin: 3px 0;">
                <input id="url" placeholder="URL (https://...)" style="flex: 1; margin-right: 5px; background: #122112; color: #eaffea; border: 1px solid #2e7d32; border-radius: 4px; padding: 4px;" />
                <button id="pasteBtn" style="padding: 3px 8px; background: #14532d; color: #d7ffd7; border: 1px solid #3dff6e; border-radius: 4px; cursor: pointer;">Paste</button>
            </div>
            <div style="display: flex; gap: 6px; margin-top: 6px;">
                <button id="createBtn" style="padding: 5px 10px; background: #14532d; color: #d7ffd7; border: 1px solid #3dff6e; border-radius: 4px; cursor: pointer;">Create Shortcut</button>
                <button id="mp3Btn" style="padding: 5px 10px; background: #14532d; color: #d7ffd7; border: 1px solid #3dff6e; border-radius: 4px; cursor: pointer;">Download MP3</button>
                <button id="mp4Btn" style="padding: 5px 10px; background: #14532d; color: #d7ffd7; border: 1px solid #3dff6e; border-radius: 4px; cursor: pointer;">Download MP4</button>
            </div>
            <div id="folder" style="margin-top: 8px; font-size: 11px; color: #7fae7f; text-align: center; width: 92%;"></div>
            <div id="status" style="margin-top: 8px; font-size: 12px; color: #a8d8a8; text-align: center; width: 92%;"></div>
            <script>
                const { ipcRenderer } = require('electron');
                const nameEl = document.getElementById('name');
                const urlEl = document.getElementById('url');
                const statusEl = document.getElementById('status');
                const buttons = ['createBtn','mp3Btn','mp4Btn'].map(id => document.getElementById(id));

                function createShortcut() {
                    const name = nameEl.value.trim(), url = urlEl.value.trim();
                    if (name && url) { ipcRenderer.send('create-shortcut', { name, url }); window.close(); }
                    else statusEl.textContent = 'Enter a name and a URL first.';
                }
                async function download(format) {
                    const url = urlEl.value.trim();
                    if (!url) { statusEl.textContent = 'Paste a URL first.'; return; }
                    buttons.forEach(b => b.disabled = true);
                    statusEl.textContent = 'Starting…';
                    const result = await ipcRenderer.invoke('download-media', { format, name: nameEl.value.trim(), url });
                    buttons.forEach(b => b.disabled = false);
                    if (!result.ok) statusEl.textContent = 'Failed: ' + result.error;
                }
                ipcRenderer.invoke('target-folder').then(f => { document.getElementById('folder').textContent = 'Saving to: ' + f; });
                ipcRenderer.on('download-status', (e, msg) => { statusEl.textContent = msg; });
                document.getElementById('pasteBtn').addEventListener('click', async () => { urlEl.value = await ipcRenderer.invoke('read-clipboard'); });
                document.getElementById('createBtn').addEventListener('click', createShortcut);
                document.getElementById('mp3Btn').addEventListener('click', () => download('mp3'));
                document.getElementById('mp4Btn').addEventListener('click', () => download('mp4'));
                document.addEventListener('keydown', (e) => { if (e.key === 'Enter') createShortcut(); });
            </script>
        </body>
        </html>`;
    win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
}

// --- Auto-update -----------------------------------------------------------
function checkForUpdates() {
    if (!app.isPackaged) return;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on("update-downloaded", (info) => {
        dialog.showMessageBox({
            type: "info",
            buttons: ["Restart now", "Later"],
            defaultId: 0,
            cancelId: 1,
            title: "Update ready",
            message: `Version ${info.version} has been downloaded.`,
            detail: "Restart now to install it, or it will install automatically next time you close the app."
        }).then(({ response }) => {
            if (response === 0) autoUpdater.quitAndInstall();
        });
    });
    autoUpdater.on("error", (err) => {
        console.error("Auto-update check failed:", err == null ? "unknown" : err.message);
    });
    autoUpdater.checkForUpdates().catch((err) => {
        console.error("Auto-update check failed:", err.message);
    });
}

app.whenReady().then(() => {
    createWindow();
    checkForUpdates();
});

ipcMain.on("create-shortcut", (event, { name, url }) => {
    if (name && url) createUrlFile(name, url);
});

ipcMain.handle("read-clipboard", () => clipboard.readText());
ipcMain.handle("target-folder", () => targetFolder);
ipcMain.handle("download-media", async (event, { format, name, url }) => {
    const sendStatus = (msg) => event.sender.send("download-status", msg);
    try {
        await downloadMedia(format, name, url, sendStatus);
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});
