const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, ipcMain, clipboard, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");

// Packaged: argv = [exe, folder?]. Dev (electron .): argv = [electron, app, folder?].
const cliArgs = process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => !a.startsWith("--"));
let targetFolder = cliArgs[0] || path.join(require("os").homedir(), "Desktop");

function createUrlFile(name, url) {
    const filePath = path.join(targetFolder, `${name}.url`);
    const content = `[InternetShortcut]\nURL=${url}\n`;

    fs.writeFile(filePath, content, (err) => {
        if (err) {
            console.error("Error writing file:", err);
        }
    });
}

function createWindow() {
    const win = new BrowserWindow({
        width: 420,
        height: 180, // Taller so nothing is cut off
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
        },
        resizable: false
    });

    win.loadURL(`data:text/html,
        <html>
        <body style="font-family: sans-serif; display: flex; flex-direction: column; align-items: center; padding: 10px; margin: 0; overflow: hidden;">
            <h3 style="margin: 5px 0;">Create URL Shortcut</h3>
            <input id="name" placeholder="Shortcut name" style="width: 90%; margin: 3px 0;" />
            
            <div style="display: flex; align-items: center; width: 90%; margin: 3px 0;">
                <input id="url" placeholder="URL (https://...)" style="flex: 1; margin-right: 5px;" />
                <button id="pasteBtn" style="padding: 3px 8px;">Paste</button>
            </div>
            
            <button id="createBtn" style="margin-top: 6px; padding: 5px 10px;">Create</button>

            <script>
                const { ipcRenderer, clipboard } = require('electron');

                function createShortcut() {
                    const name = document.getElementById('name').value.trim();
                    const url = document.getElementById('url').value.trim();
                    if (name && url) {
                        ipcRenderer.send('create-shortcut', { name, url });
                        window.close();
                    }
                }

                document.getElementById('pasteBtn').addEventListener('click', () => {
                    document.getElementById('url').value = clipboard.readText();
                });

                document.getElementById('createBtn').addEventListener('click', createShortcut);

                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        createShortcut();
                    }
                });
            </script>
        </body>
        </html>`
    );
}


// --- Auto-update -----------------------------------------------------------
// On launch (packaged builds only), check GitHub Releases for a newer
// version. If one exists it downloads in the background; once ready, offer
// to restart now or install automatically on next quit.
function checkForUpdates() {
    if (!app.isPackaged) return; // dev runs have no update feed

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

    // Never let an update problem (offline, no releases yet, etc.)
    // stop the app from opening.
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
    if (name && url) {
        createUrlFile(name, url);
    }
});
