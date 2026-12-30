const fs = require("fs");
const path = require("path");
const { app, BrowserWindow, ipcMain, clipboard } = require("electron");

let targetFolder = process.argv[2] || path.join(require("os").homedir(), "Desktop");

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

app.whenReady().then(createWindow);

ipcMain.on("create-shortcut", (event, { name, url }) => {
    if (name && url) {
        createUrlFile(name, url);
    }
});
