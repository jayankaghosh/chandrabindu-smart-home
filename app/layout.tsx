import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Chandrabindu", template: "Chandrabindu | %s" },
  description: "Control your home",
};

export const viewport: Viewport = {
  themeColor: "#eceef3",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem('theme');if(t==='dark'||(!t&&window.matchMedia&&window.matchMedia('(prefers-color-scheme:dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}try{var u=localStorage.getItem('ui-theme');u=/^\\/(games|play)$/.test(location.pathname)?'games':(u==='classic'||u==='nebula')?u:'sleek';document.documentElement.dataset.ui=u;if(u==='nebula'){document.documentElement.classList.add('dark')}}catch(e){}`,
          }}
        />
        {/* Disable pinch-zoom / double-tap-zoom (iOS Safari ignores the viewport
            user-scalable flag, so block the gesture + multi-touch events too). Not on the
            game pages, where it would swallow quick taps. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `if(document.documentElement.dataset.ui!=='games'){document.addEventListener('gesturestart',function(e){e.preventDefault()},{passive:false});document.addEventListener('gesturechange',function(e){e.preventDefault()},{passive:false});document.addEventListener('touchmove',function(e){if(e.touches&&e.touches.length>1)e.preventDefault()},{passive:false});var _lt=0;document.addEventListener('touchend',function(e){var n=Date.now();if(n-_lt<=300)e.preventDefault();_lt=n},{passive:false})}`,
          }}
        />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
