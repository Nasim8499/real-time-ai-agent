import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agents — live browser AI workspace",
  description: "Chat with AI agents that research with Exa and operate a live, real-time browser you can take over.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#f0f0ee] text-neutral-900 antialiased">{children}</body>
    </html>
  );
}
