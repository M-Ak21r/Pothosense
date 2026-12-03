"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo } from "react";
import L from "leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";

const severityColors = {
  LOW: "#22c55e",
  MEDIUM: "#eab308",
  HIGH: "#f97316",
  CRITICAL: "#dc2626",
};

function FitMapToReports({ reports }) {
  const map = useMap();
  useEffect(() => {
    if (reports.length === 1) {
      map.setView([reports[0].latitude, reports[0].longitude], 14);
    } else if (reports.length > 1) {
      map.fitBounds(
        reports.map((report) => [report.latitude, report.longitude]),
        { padding: [36, 36], maxZoom: 14 },
      );
    }
  }, [map, reports]);
  return null;
}

function reportIcon(severity) {
  const color = severityColors[severity] || "#64748b";
  return L.divIcon({
    className: "",
    html: `<span style="background-color:${color}" class="pothosense-map-dot"></span>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

function ReportMarker({ report }) {
  const effectiveSeverity = report.verifiedSeverity || report.severity;
  const icon = useMemo(() => reportIcon(effectiveSeverity), [effectiveSeverity]);
  return (
    <Marker icon={icon} position={[report.latitude, report.longitude]}>
      <Popup minWidth={240}>
        <article className="w-60 text-slate-900">
          <Image
            alt="Pothole report"
            className="mb-3 h-32 w-full rounded-lg object-cover"
            height={128}
            src={report.imageUrl}
            unoptimized
            width={240}
          />
          <h2 className="break-all text-sm font-semibold">Report {report.id}</h2>
          <dl className="mt-2 space-y-1 text-xs">
            <div className="flex justify-between gap-3"><dt>AI severity</dt><dd className="font-medium">{report.severity}</dd></div>
            {report.verifiedSeverity && (
              <div className="flex justify-between gap-3"><dt>Verified severity</dt><dd className="font-medium">{report.verifiedSeverity}</dd></div>
            )}
            <div className="flex justify-between gap-3"><dt>Review</dt><dd>{report.reviewStatus}</dd></div>
            <div className="flex justify-between gap-3"><dt>Confidence</dt><dd>{(report.confidence * 100).toFixed(1)}%</dd></div>
            <div className="flex justify-between gap-3"><dt>Coordinates</dt><dd>{report.latitude}, {report.longitude}</dd></div>
            <div className="flex justify-between gap-3">
              <dt>Maintenance</dt>
              <dd>{report.ticket ? report.ticket.status : "No ticket"}</dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-200 pt-2 text-xs font-medium">
            <Link className="text-emerald-800 hover:underline" href={`/reports/${report.id}`}>Report details</Link>
            {report.ticket && (
              <Link className="text-emerald-800 hover:underline" href={`/maintenance/tickets/${report.ticket.id}`}>
                Ticket details
              </Link>
            )}
          </div>
        </article>
      </Popup>
    </Marker>
  );
}

export default function MapView({ reports }) {
  const center = reports.length ? [reports[0].latitude, reports[0].longitude] : [0, 0];
  return (
    <MapContainer center={center} className="h-full w-full" scrollWheelZoom>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitMapToReports reports={reports} />
      <MarkerClusterGroup chunkedLoading showCoverageOnHover={false}>
        {reports.map((report) => <ReportMarker key={report.id} report={report} />)}
      </MarkerClusterGroup>
    </MapContainer>
  );
}
