import type { ReactNode } from "react";

/** Dibujo básico del equipo de hogar que el kit alimenta. */
export function KitLoadIcon({
  id,
  label,
  className = "",
}: {
  id: string;
  label?: string;
  className?: string;
}) {
  const kind = resolveKind(id, label);
  return (
    <span className={`kit-load-icon ${className}`} aria-hidden>
      {kind === "pc" ? <PcIcon /> : null}
      {kind === "printer" ? <PrinterIcon /> : null}
      {kind === "bulb" ? <BulbIcon /> : null}
      {kind === "camera" ? <CameraIcon /> : null}
      {kind === "network" ? <NetworkIcon /> : null}
      {kind === "tv" ? <TvIcon /> : null}
      {kind === "fan" ? <FanIcon /> : null}
      {kind === "phone" ? <PhoneIcon /> : null}
      {kind === "other" ? <PlugIcon /> : null}
    </span>
  );
}

function resolveKind(id: string, label = ""): string {
  const key = `${id} ${label}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/\b(pc|comput|laptop|portatil|notebook)\b/.test(key)) return "pc";
  if (/\b(impresor|printer)\b/.test(key)) return "printer";
  if (/\b(bombill|lampara|luz|led)\b/.test(key)) return "bulb";
  if (/\b(camar|cctv|seguridad)\b/.test(key)) return "camera";
  if (/\b(router|grabador|modem|wifi|nvr|dvr|red)\b/.test(key)) return "network";
  if (/\b(tv|televisor|television|pantalla)\b/.test(key)) return "tv";
  if (/\b(ventilador|abanico)\b/.test(key)) return "fan";
  if (/\b(celular|telefono|movil)\b/.test(key)) return "phone";
  return "other";
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 64 64" width="56" height="56" fill="none" role="presentation">
      {children}
    </svg>
  );
}

function PcIcon() {
  return (
    <Frame>
      <rect x="8" y="10" width="48" height="32" rx="3" stroke="currentColor" strokeWidth="2.2" />
      <rect x="12" y="14" width="40" height="24" rx="1.5" fill="currentColor" opacity="0.18" />
      <path d="M22 48h20" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M28 42v6M36 42v6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <rect x="18" y="50" width="28" height="4" rx="1.5" fill="currentColor" opacity="0.7" />
    </Frame>
  );
}

function PrinterIcon() {
  return (
    <Frame>
      <rect x="18" y="8" width="28" height="12" rx="2" stroke="currentColor" strokeWidth="2.2" />
      <rect x="10" y="20" width="44" height="22" rx="3" stroke="currentColor" strokeWidth="2.2" />
      <rect x="18" y="36" width="28" height="16" rx="2" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="46" cy="28" r="2.2" fill="currentColor" />
      <path d="M22 44h20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M22 48h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </Frame>
  );
}

function BulbIcon() {
  return (
    <Frame>
      <path
        d="M32 8c-8.5 0-15 6.4-15 14.3 0 5.2 2.8 9.7 7 12.2V40h16v-5.5c4.2-2.5 7-7 7-12.2C47 14.4 40.5 8 32 8Z"
        stroke="currentColor"
        strokeWidth="2.2"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M26 44h12M27 48h10M29 52h6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M28 22c2-3 5-4 8-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
    </Frame>
  );
}

function CameraIcon() {
  return (
    <Frame>
      <rect x="10" y="20" width="36" height="26" rx="4" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="28" cy="33" r="8" stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity="0.16" />
      <circle cx="28" cy="33" r="3.2" fill="currentColor" />
      <path d="M46 28l10-5v22l-10-5V28Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <circle cx="16" cy="26" r="1.8" fill="currentColor" />
      <path d="M18 16h10l3 4H21l-3-4Z" fill="currentColor" opacity="0.75" />
    </Frame>
  );
}

function NetworkIcon() {
  return (
    <Frame>
      <rect x="12" y="28" width="40" height="18" rx="3" stroke="currentColor" strokeWidth="2.2" />
      <rect x="18" y="14" width="28" height="12" rx="2" stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity="0.14" />
      <circle cx="20" cy="37" r="2" fill="currentColor" />
      <circle cx="28" cy="37" r="2" fill="currentColor" />
      <path d="M36 34h10v6H36z" stroke="currentColor" strokeWidth="2" />
      <path d="M22 50h20" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M26 46v4M38 46v4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </Frame>
  );
}

function TvIcon() {
  return (
    <Frame>
      <rect x="8" y="14" width="48" height="32" rx="3" stroke="currentColor" strokeWidth="2.2" />
      <rect x="12" y="18" width="40" height="24" rx="1.5" fill="currentColor" opacity="0.16" />
      <path d="M24 52h16M32 46v6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </Frame>
  );
}

function FanIcon() {
  return (
    <Frame>
      <circle cx="32" cy="32" r="4" fill="currentColor" />
      <path
        d="M32 12c6 6 6 14 0 20-6-6-6-14 0-20Z"
        stroke="currentColor"
        strokeWidth="2.2"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path
        d="M48 40c-8 2-14-2-16-10 8 2 14 6 16 10Z"
        stroke="currentColor"
        strokeWidth="2.2"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path
        d="M16 40c2-4 8-8 16-10-2 8-8 12-16 10Z"
        stroke="currentColor"
        strokeWidth="2.2"
        fill="currentColor"
        fillOpacity="0.14"
      />
      <path d="M32 48v6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M24 56h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </Frame>
  );
}

function PhoneIcon() {
  return (
    <Frame>
      <rect x="20" y="8" width="24" height="48" rx="4" stroke="currentColor" strokeWidth="2.2" />
      <rect x="24" y="14" width="16" height="30" rx="1.5" fill="currentColor" opacity="0.16" />
      <circle cx="32" cy="50" r="2.2" fill="currentColor" />
    </Frame>
  );
}

function PlugIcon() {
  return (
    <Frame>
      <rect x="18" y="24" width="28" height="22" rx="4" stroke="currentColor" strokeWidth="2.2" />
      <path d="M26 24V14M38 24V14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M32 46v8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="26" cy="35" r="2" fill="currentColor" />
      <circle cx="38" cy="35" r="2" fill="currentColor" />
    </Frame>
  );
}
