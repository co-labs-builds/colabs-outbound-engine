import type { Metadata } from "next";
import "./globals.css";
import Preloader from "@/components/Preloader";

export const metadata: Metadata = {
  title: "Ensemble · Outbound Experiment Analyzer",
  description: "Internal outbound experiment analyzer and pre-send enrichment engine.",
};

const themeScript = `try{var t=localStorage.getItem('ensemble-theme');if(t!=='paper'){document.documentElement.classList.add('dark')}}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen font-sans">
        <Preloader />
        {children}
      </body>
    </html>
  );
}
