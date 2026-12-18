import AppKit
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow?
    private var serverProcess: Process?
    private let port = "38992"

    func applicationDidFinishLaunching(_ notification: Notification) {
        startServer()
        createWindow()
    }

    func applicationWillTerminate(_ notification: Notification) {
        serverProcess?.terminate()
    }

    private func startServer() {
        guard let resourcesPath = Bundle.main.resourcePath else {
            return
        }

        let serverPath = "\(resourcesPath)/app/.next/standalone/server.js"
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        process.arguments = ["node", serverPath]
        process.environment = [
            "NODE_ENV": "production",
            "HOSTNAME": "127.0.0.1",
            "PORT": port,
            "PATH": "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        ]
        process.currentDirectoryURL = URL(fileURLWithPath: "\(resourcesPath)/app/.next/standalone")

        do {
            try process.run()
            serverProcess = process
        } catch {
            presentError("Не удалось запустить локальный сервер: \(error.localizedDescription)")
        }
    }

    private func createWindow() {
        let configuration = WKWebViewConfiguration()
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.setValue(false, forKey: "drawsBackground")

        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1440, height: 920),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        window.title = "CryptoWatcher"
        window.minSize = NSSize(width: 1180, height: 720)
        window.center()
        window.contentView = webView
        window.makeKeyAndOrderFront(nil)
        self.window = window

        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
            webView.load(URLRequest(url: URL(string: "http://127.0.0.1:\(self.port)")!))
        }
    }

    private func presentError(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "CryptoWatcher"
        alert.informativeText = message
        alert.runModal()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.activate(ignoringOtherApps: true)
app.run()
