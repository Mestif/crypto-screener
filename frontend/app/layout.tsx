import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { WorkspaceProvider } from "@/components/workspace/workspace-provider";

export const metadata: Metadata = {
  title: "CryptoWatcher",
  description: "Realtime Binance Futures market scanner"
};

export default function RootLayout({
	children
}: Readonly<{
	children: ReactNode;
}>) {
  return (
    <html lang="en">
      {/* The pre-paint script intentionally restores local theme attributes before hydration. */}
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: initialThemeScript }} />
        <WorkspaceProvider />
        {children}
      </body>
    </html>
  );
}

const initialThemeScript = `
try {
  var raw = window.localStorage.getItem("screener.workspace.layout.v1");
  var parsed = raw ? JSON.parse(raw) : null;
  var theme = parsed && typeof parsed.theme === "string" ? parsed.theme : "terminal";
  document.body.dataset.theme = theme;
  document.body.dataset.font = "system";
} catch (_) {
  document.body.dataset.theme = "terminal";
  document.body.dataset.font = "system";
}
`;
