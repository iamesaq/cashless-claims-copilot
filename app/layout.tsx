import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cashless Claims Copilot",
  description: "Cashless hospitalization claim intake, review and status."
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN">
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com"/>
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/>
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&display=swap"/>
    </head>
    <body>{children}</body>
  </html>;
}
