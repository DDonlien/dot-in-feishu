import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FeishuDot",
  description: "飞书消息服务",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh">
      <body className="antialiased">{children}</body>
    </html>
  );
}
