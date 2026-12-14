import type { Metadata, Viewport } from "next";
import { JetBrains_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import "./globals.css";

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const description =
  "Navy Seabee turned teacher turned data leader. I lead the data team at StackBlitz, build the tests that prove data tools are right, and compile small autocomplete models for fun.";

export const metadata: Metadata = {
  metadataBase: new URL("https://tmickleydoyle.vercel.app"),
  title: "Thomas Mickley-Doyle",
  description,
  openGraph: {
    title: "Thomas Mickley-Doyle",
    description,
    type: "profile",
    url: "/",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ece8df" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0c0c" },
  ],
};

// Runs before first paint: play the typed intro once per tab, never for
// visitors who ask for reduced motion, and not when the link points at a
// particular section (they came for that, not for the intro).
const typingFlag = `try{if(!sessionStorage.getItem("typed")&&!location.hash&&!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.typing="1"}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: typingFlag }} />
      </head>
      <body className={`${mono.variable} font-mono antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
