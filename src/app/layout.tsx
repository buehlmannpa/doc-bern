import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import BottomNav from "@/components/BottomNav";
import Header from "@/components/Header";
import Sidebar from "@/components/Sidebar";
import ThemeProvider from "@/components/ThemeProvider";
import MaintenanceScreen from "@/components/MaintenanceScreen";
import EnvBadge from "@/components/EnvBadge";
import LegalFooter from "@/components/LegalFooter";
import SeasonLayer from "@/components/season/SeasonLayer";
import { WinterScene } from "@/components/season/ChristmasArt";
import { getMaintenance } from "@/lib/db";
import { getLegal } from "@/lib/legal";
import { getSiteTheme } from "@/lib/site-theme";
import { missingLegal } from "@/lib/legal-info";
import { zurichToday } from "@/lib/event-dates";

export const metadata: Metadata = {
  title: "DOC Bern – Ducati Official Club Bern",
  description: "Die App des Ducati Official Club Bern. Events, News, Vorteile und Partner.",
  manifest: "/manifest.json",
  icons: { icon: [{ url: "/favicon.ico", sizes: "any" }] },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "DOC Bern",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

// Setzt Theme + Akzentfarbe synchron vor dem ersten Paint (verhindert Flackern).
const noFlashScript = `(function(){try{
var r=document.documentElement;
r.style.setProperty('--accent','227, 6, 19');r.style.setProperty('--accent-hex','#e30613');r.style.setProperty('--accent-foreground','#ffffff');
var m=localStorage.getItem('doc-bern-theme')||'auto';
var dark=m==='dark'||(m==='auto'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
r.setAttribute('data-theme',dark?'dark':'light');
}catch(e){}})();`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const pathname = (await headers()).get("x-pathname") || "";
  const isAdmin = pathname.startsWith("/admin");
  const [maintenance, legal, theme] = await Promise.all([getMaintenance(), getLegal(), getSiteTheme()]);
  const showMaintenance = maintenance && !isAdmin;

  return (
    <html lang="de" data-season={isAdmin || showMaintenance ? "none" : theme}>
      <head>
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <script dangerouslySetInnerHTML={{ __html: noFlashScript }} />
      </head>
      <body>
        <ThemeProvider>
          <EnvBadge />
          {showMaintenance ? (
            <MaintenanceScreen />
          ) : (
            <>
              {theme !== "none" && <SeasonLayer theme={theme} />}
              {/* Desktop: Seitenleiste */}
              <Sidebar />
              {/* Mobile: oberer Header + untere Navigation */}
              <div className="lg:hidden">
                <Header />
              </div>
              <div className="lg:pl-64">
                <main className="max-w-lg mx-auto pt-[68px] pb-28 px-4 lg:max-w-6xl lg:pt-10 lg:pb-12 lg:px-10">
                  {children}
                  {theme === "christmas" && <WinterScene />}
                  {missingLegal(legal).length === 0 && <LegalFooter name={legal.name} year={zurichToday().slice(0, 4)} />}
                </main>
              </div>
              <div className="lg:hidden">
                <BottomNav />
              </div>
            </>
          )}
        </ThemeProvider>
      </body>
    </html>
  );
}
