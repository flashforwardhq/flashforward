// The one HTML page. Every screen is drawn in the browser (routes are #/…), so this is all the static export holds.
import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '../styles/app.css';

export const metadata: Metadata = {
  title: 'FlashForward',
  robots: { index: false, follow: false },
  icons: { icon: { url: '/favicon.svg', type: 'image/svg+xml' } },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

// The saved theme is applied before anything paints, so a dark page never flashes white.
const THEME = `try { var t = localStorage.getItem('ff-theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) {}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME }} /></head>
      <body>
        {children}
        <noscript>FlashForward needs JavaScript.</noscript>
      </body>
    </html>
  );
}
