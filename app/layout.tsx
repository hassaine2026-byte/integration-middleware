import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Integration Middleware - Deltek to ADP",
  description:
    "Moves approved time from Deltek to ADP payroll: paycode mapping, employee cross-reference, and sync runs.",
};

// Plain operations console. Only the middle piece: no Deltek timesheet
// screens, no ADP timecard screens.
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const link =
    "px-3 py-2 rounded text-sm font-medium text-gray-700 hover:bg-gray-100";
  return (
    <html lang="en">
      <body className="bg-gray-50 text-gray-900">
        <header className="bg-white border-b">
          <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-4 flex-wrap">
            <h1 className="text-lg font-bold">
              Integration Middleware
              <span className="block text-xs font-normal text-gray-500">
                Deltek time to ADP payroll
              </span>
            </h1>
            <nav className="flex gap-1 flex-wrap ml-auto">
              <Link className={link} href="/">Dashboard</Link>
              <Link className={link} href="/sync">Run sync</Link>
              <Link className={link} href="/mappings">Paycode mapping</Link>
              <Link className={link} href="/xrefs">Employee cross-reference</Link>
              <Link className={link} href="/connections">Connections</Link>
              <Link className={link} href="/guide">Guide</Link>
            </nav>
          </div>
        </header>
        <main className="max-w-5xl mx-auto px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
