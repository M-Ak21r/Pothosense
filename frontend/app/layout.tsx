import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pothosense",
  description: "Municipal road-monitoring platform foundation",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
