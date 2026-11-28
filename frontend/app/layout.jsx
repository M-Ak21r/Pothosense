import "./globals.css";
export const metadata = {
    title: {
        default: "Pothosense | Municipal Road Intelligence",
        template: "%s | Pothosense",
    },
    description: "Secure municipal road-monitoring workspace",
};
export default function RootLayout({ children }) {
    return (<html lang="en">
      <body>{children}</body>
    </html>);
}
