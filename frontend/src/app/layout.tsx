import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Voice Agent | AI-Powered Voice Assistant",
  description: "A standalone AI voice agent. Speak naturally and receive intelligent spoken responses powered by Gemini AI with real-time streaming.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full dark antialiased">
      <body className="min-h-full h-full bg-background text-foreground font-sans bg-noise">
        {children}
      </body>
    </html>
  );
}
