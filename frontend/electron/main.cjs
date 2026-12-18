/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow } = require("electron");
const path = require("node:path");

const isDev = process.env.NODE_ENV !== "production";
const devUrl = process.env.NEXT_DEV_URL || "http://localhost:3000";
const productionPort = "38991";
const productionUrl = `http://127.0.0.1:${productionPort}`;
let productionServerStarted = false;

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: "#0f1419",
    title: "CryptoWatcher",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  void window.loadURL(isDev ? devUrl : productionUrl);
}

function startProductionServer() {
  if (isDev || productionServerStarted) {
    return;
  }

  const serverPath = path.join(process.resourcesPath, "app", ".next", "standalone", "server.js");
  process.env.HOSTNAME = "127.0.0.1";
  process.env.PORT = productionPort;
  require(serverPath);
  productionServerStarted = true;
}

app.whenReady().then(() => {
  startProductionServer();
  setTimeout(createWindow, isDev ? 0 : 1200);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
