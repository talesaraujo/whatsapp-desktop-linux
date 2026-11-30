import { app, BrowserWindow, ipcMain, shell } from "electron";
import path from "path";
import { findInArgv, toWebUrl, WEB_URL } from "./deep-link";
import ChromeVersionFix from "./fix/chrome-version-fix";
import Electron21Fix from "./fix/electron-21-fix";
import FontModule from "./module/font-module";
import HotkeyModule from "./module/hotkey-module";
import ModuleManager from "./module/module-manager";
import TrayModule from "./module/tray-module";
import WindowSettingsModule from "./module/window-settings-module";

// Use the Chromium version bundled with Electron, so WhatsApp Web never sees an outdated browser.
// Only the major version is exposed, matching Chrome's reduced user agent.
const CHROME_MAJOR = process.versions.chrome.split(".")[0];
const USER_AGENT = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`;

export default class WhatsApp {

    private readonly window: BrowserWindow;
    private readonly moduleManager: ModuleManager;
    public quitting = false;

    constructor() {
        this.window = new BrowserWindow({
            title: "WhatsApp",
            width: 1100,
            height: 700,
            minWidth: 650,
            minHeight: 550,
            show: !process.argv.includes("--start-hidden"),
            webPreferences: {
                preload: path.join(__dirname, 'preload.js'),
                contextIsolation: false // native Notification override in preload :(
            }
        });

        this.moduleManager = new ModuleManager([
            new Electron21Fix(),
            new FontModule(this.window),
            new HotkeyModule(this, this.window),
            new TrayModule(this, this.window),
            new WindowSettingsModule(this, this.window),
            new ChromeVersionFix(this)
        ]);
    }

    public init() {
        this.handleLinks();
        this.registerListeners();

        this.moduleManager.beforeLoad();

        this.window.setMenu(null);
        // Started from a WhatsApp link (e.g. "xdg-open whatsapp://channel/<code>"): open it right away.
        this.load(findInArgv(process.argv) ?? WEB_URL);

        this.moduleManager.onLoad();

        // Se iniciado com --new-chat, abre nova conversa após carregar
        if (process.argv.includes('--new-chat')) {
            this.window.webContents.once('did-finish-load', () => {
                // Aguarda a interface do WhatsApp carregar
                setTimeout(() => this.openNewChat(), 2000);
            });
        }
    }

    public reload() {
        this.window.webContents.reloadIgnoringCache();
    }

    public quit() {
        this.quitting = true;
        this.moduleManager.onQuit();
        app.quit();
    }
    
    private load(url: string) {
        this.window.loadURL(url, { userAgent: USER_AGENT });
    }

    private handleLinks() {
        this.window.webContents.setWindowOpenHandler(details => {
            // WhatsApp links (channels, group invites, wa.me) open here instead of in the browser.
            const webUrl = toWebUrl(details.url);
            if (webUrl !== null) {
                this.load(webUrl);
                return { action: 'deny' };
            }

            if (details.url != this.window.webContents.getURL()) {
                shell.openExternal(details.url);
                return { action: 'deny' };
            }
            return { action: 'allow' };
        });
    }

    private registerListeners() {
        app.on('second-instance', (_event, argv) => {
            this.window.show();
            this.window.focus();

            const webUrl = findInArgv(argv);
            if (webUrl !== null) {
                this.load(webUrl);
            } else if (argv.includes('--new-chat')) {
                this.openNewChat();
            }
        });

        ipcMain.on('notification-click', () => this.window.show());
    }

    private openNewChat() {
        // Clica no botão de nova conversa do WhatsApp Web
        this.window.webContents.executeJavaScript(`
            document.querySelector('[data-icon="new-chat-outline"]')?.closest('button')?.click();
        `);
    }
};
