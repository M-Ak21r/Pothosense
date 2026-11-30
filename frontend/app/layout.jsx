import { jsx as _jsx } from "react/jsx-runtime";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import "react-leaflet-cluster/dist/assets/MarkerCluster.css";
import "react-leaflet-cluster/dist/assets/MarkerCluster.Default.css";
export const metadata = {
    title: {
        default: "Pothosense | Municipal Road Intelligence",
        template: "%s | Pothosense",
    },
    description: "Secure municipal road-monitoring workspace",
};
export default function RootLayout({ children }) {
    return (_jsx("html", { lang: "en", children: _jsx("body", { children: children }) }));
}
