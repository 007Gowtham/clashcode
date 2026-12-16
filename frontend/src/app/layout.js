import { Suspense } from "react";
import { Plus_Jakarta_Sans, Inter, JetBrains_Mono, Geist, Noto_Sans } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/context/AuthContext";
import { ToastProvider } from "@/components/fun/Toaster";
import Navbar from "@/components/Navbar";

// Typography (all Google Fonts):
//   Plus Jakarta Sans — headings and titles (clean, modern, confident)
//   Inter            — body text and UI
//   JetBrains Mono   — code, room/squad codes, test input/output
const heading = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-heading",
  display: "swap",
});

const ui = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ui",
  display: "swap",
});

// Landing page brand type: Geist for headings, Noto Sans for body (regular + medium)
const display = Geist({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-display",
  display: "swap",
});

const body = Noto_Sans({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-body",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono-code",
  display: "swap",
});

export const metadata = {
  title: "ClashCode — code battles with friends",
  description: "ClashCode: jump into a room with friends, solve problems against the clock and climb the live leaderboard.",
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={`${heading.variable} ${ui.variable} ${mono.variable} ${display.variable} ${body.variable} h-full antialiased`}
    >
      <body className="h-full w-full overflow-hidden flex flex-row bg-canvas text-fg font-sans">
        <AuthProvider>
          <ToastProvider>
            {/* Left icon rail; hides itself on auth pages and the full-screen editors */}
            <Suspense fallback={null}>
              <Navbar />
            </Suspense>
            <main className="flex-1 min-w-0 min-h-0 h-full overflow-hidden flex flex-col">
              {children}
            </main>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
