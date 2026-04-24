const { app, BrowserWindow } = require('electron');
const path = require('path');

if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
    try {
        require('electron-reloader')(module, {
            debug: true,
            watchRenderer: true
        });
    } catch (err) {
        console.log('Reloader error:', err);
    }
}

function createWindow() {
    const win = new BrowserWindow({
        width: 800,
        height: 600,
        backgroundColor: '#000000',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true
        }
    });

    win.loadFile('index.html');
    win.setMenuBarVisibility(false);

    if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
        win.webContents.openDevTools({ mode: 'detach' });
    }
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });

    app.on('web-contents-created', (event, contents) => {
        contents.on('console-message', (event, level, message, line, sourceId) => {
            console.log(`[Renderer] ${message} (line ${line})`);
        });
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
