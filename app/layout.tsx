import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Village Kitchen | Restaurant Manager", description: "Restaurant operations for Village Kitchen branches." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
