import type { ReactElement } from "react";
import type { AppView, ProviderId } from "../types.js";

type IconProps = { size?: number; className?: string };

export function IconSessions({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M2 3.5A1.5 1.5 0 0 1 3.5 2h5A1.5 1.5 0 0 1 10 3.5V5h2.5A1.5 1.5 0 0 1 14 6.5v6A1.5 1.5 0 0 1 12.5 14h-9A1.5 1.5 0 0 1 2 12.5v-9ZM3.5 3a.5.5 0 0 0-.5.5V6h6V3.5a.5.5 0 0 0-.5-.5h-5ZM3 7v5.5a.5.5 0 0 0 .5.5h9a.5.5 0 0 0 .5-.5V7H3Z"
      />
    </svg>
  );
}

export function IconSearch({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M6.5 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 1a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm4.85 7.35 2.8 2.8-.7.7-2.8-2.8.7-.7Z"
      />
    </svg>
  );
}

export function IconDiff({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M3 2h7v1H4v10h9V7h1v7H3V2Zm9-1 3 3-3 3V3h-2V1h2ZM6 5h6v1H6V5Zm0 3h4v1H6V8Z"
      />
    </svg>
  );
}

export function IconTimeline({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M2 3h12v1H2V3Zm0 4h8v1H2V7Zm0 4h10v1H2v-1Zm10-6h2v6h-1V6h-1V5Z"
      />
    </svg>
  );
}

export function IconChart({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M3 13V8h2v5H3Zm4 0V3h2v10H7Zm4 0V6h2v7h-2Z"
      />
    </svg>
  );
}

export function IconAgents({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M8 1 10 4.5h3L11 8l2 4.5H9L8 15l-1-2.5H3L5 8 3 4.5h3L8 1Zm0 3.2L7.2 6H5l1.2 2L5 10h2.2L8 12.8 8.8 10H11l-1.2-2L11 6H8.8L8 4.2Z"
      />
    </svg>
  );
}

export function IconSetup({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M8 1.5 9.2 3h1.3l.5 1.3 1.2-.3.9 1-.9 1 .3 1.2-1.3.5-.5 1.3H9.2L8 11.5 6.8 10H5.5l-.5-1.3-1.2.3-.9-1 .9-1-.3-1.2 1.3-.5.5-1.3h1.3L8 1.5ZM8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"
      />
    </svg>
  );
}

export function IconRefresh({ size = 16, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M8 2.5a5.5 5.5 0 0 1 5.45 4.65h-1.1A4.5 4.5 0 1 0 8 12.5v1A5.5 5.5 0 1 1 8 2.5Zm.5-2v3h-3v1h4V.5Z"
      />
    </svg>
  );
}

export function IconFolder({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1 1.5h5.5A1.5 1.5 0 0 1 14 6v6.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12.5V4.5Z"
      />
    </svg>
  );
}

export function IconChevron({ open, size = 12, className }: IconProps & { open: boolean }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden
      style={{ transform: open ? "rotate(90deg)" : undefined }}
    >
      <path fill="currentColor" d="M6 4l4 4-4 4V4Z" />
    </svg>
  );
}

export function IconTerminal({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path fill="currentColor" d="M2 3h12v10H2V3Zm1 1v8h10V4H3Zm1.5 2 2 2-2 2v-1l1-1-1-1V7Zm2.5 4h4v1H6v-1Z" />
    </svg>
  );
}

export function IconPin({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path fill="currentColor" d="M8 1 9 5h3l-2 2 1 5-2-1-2 1 1-5-2-2h3L8 1Z" />
    </svg>
  );
}

export function IconMore({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M3.5 8a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm3.25 0a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm3.25 0a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Z"
      />
    </svg>
  );
}

export function IconHide({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M8 3c2.8 0 5.2 1.6 6.5 4-.3.5-.6 1-1 1.4l-1-1c.7-1.1 1.8-2 3-2.5C14.5 6.2 11.5 4 8 4 4.5 4 1.5 6.2.5 8.9c.7.5 1.8 1.4 3 2.5l-1 1C2.1 12.3 1.8 11.8 1.5 11.3 2.8 8.9 5.2 7 8 7Zm0 2a3 3 0 0 0-2.8 4l1.2-1.2a1.5 1.5 0 1 1 2.1-2.1L9.2 9A3 3 0 0 0 8 5Zm5.3 3.3-5.6 5.6-.7-.7 5.6-5.6.7.7Z"
      />
    </svg>
  );
}

export function IconOpenPanel({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path fill="currentColor" d="M2 2h12v12H2V2Zm1 1v4h5V3H3Zm6 0v10h4V3H9ZM3 8v7h5V8H3Z" />
    </svg>
  );
}

export function IconFilter({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path fill="currentColor" d="M2 3h12v1.5L9 9v4l-2 1V9L2 4.5V3Z" />
    </svg>
  );
}

export function IconSliders({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M2 4h3.1a2 2 0 0 0 3.8 0H14v1H8.9a2 2 0 0 0-3.8 0H2V4Zm6 4h5v1H9.1a2 2 0 0 0-3.8 0H2V8h3.3a2 2 0 0 0 3.7 0ZM5 12a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm7-4h1v5h-1V8Z"
      />
    </svg>
  );
}

export function IconCopy({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M5 2h7a2 2 0 0 1 2 2v7h-1V4H5V2Zm-2 2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 1a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H3Z"
      />
    </svg>
  );
}

export function IconEdit({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M11.5 2.5 13.5 4.5 6 12H4V10l7.5-7.5Zm1-1 1 1L12 5 11 4 12.5 1.5Z"
      />
    </svg>
  );
}

export function IconScrollDown({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path fill="currentColor" d="M4 6l4 5 4-5H4Z" />
    </svg>
  );
}

export function IconSend({ size = 14, className }: IconProps) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden>
      <path fill="currentColor" d="M2 2l12 6-12 6 3-6-3-6Zm2.8 6L4 11.2 10.5 8 4 4.8 4.8 8Z" />
    </svg>
  );
}

const NAV_ICONS: Record<AppView, (p: IconProps) => ReactElement> = {
  sessions: IconSessions,
  session: IconSessions,
  search: IconSearch,
  diff: IconDiff,
  timeline: IconTimeline,
  dashboard: IconChart,
  agents: IconAgents,
  setup: IconSetup,
};

export function navIconFor(view: AppView, props?: IconProps) {
  const C = NAV_ICONS[view] ?? IconSessions;
  return <C {...props} />;
}

const CLAUDE_RAYS = [0, 45, 90, 135, 180, 225, 270, 315] as const;

/** Brand-inspired silhouettes (inline SVG, no CDN). */
export function ProviderGlyph({ provider, size = 14 }: { provider: ProviderId; size?: number }) {
  const s = size;
  switch (provider) {
    case "cursor":
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden>
          <path
            fill="var(--pv-cursor)"
            d="M8 1.25 14.25 4.75v6.5L8 14.75 1.75 11.25V4.75L8 1.25Z"
          />
          <path fill="color-mix(in srgb, var(--pv-cursor) 72%, #000)" d="M8 4.5 14.25 4.75v3L11 7 8 5.75 8 4.5Z" />
          <path
            fill="var(--sh-bg)"
            fillOpacity="0.92"
            d="M8 5.75 11 7v3.25L8 12.25 5 10.25V7L8 5.75Z"
          />
          <path fill="var(--pv-cursor)" d="M1.75 4.75 8 5.75V12.25L1.75 11.25V4.75Z" opacity="0.88" />
        </svg>
      );
    case "codex":
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden>
          <g fill="var(--pv-codex)" transform="translate(8 8)">
            <path d="M0-4.2c2.3 0 3.8 1.35 3.8 3.1 0 1.1-.55 2-1.45 2.55.95.45 1.55 1.35 1.55 2.45 0 2.2-2.05 3.6-4.9 3.6-.85 0-1.55-.15-2.2-.4v-1.35c.6.3 1.3.45 2.05.45 1.65 0 2.65-.75 2.65-1.85 0-1.05-.85-1.65-2.35-1.65h-1.05V5.35h1c1.35 0 2.15-.6 2.15-1.55 0-.9-.8-1.5-2.05-1.5-.7 0-1.35.15-1.9.45V1.4c.7-.35 1.5-.55 2.35-.55Z" />
            <path d="M0-4.2c2.3 0 3.8 1.35 3.8 3.1 0 1.1-.55 2-1.45 2.55.95.45 1.55 1.35 1.55 2.45 0 2.2-2.05 3.6-4.9 3.6-.85 0-1.55-.15-2.2-.4v-1.35c.6.3 1.3.45 2.05.45 1.65 0 2.65-.75 2.65-1.85 0-1.05-.85-1.65-2.35-1.65h-1.05V5.35h1c1.35 0 2.15-.6 2.15-1.55 0-.9-.8-1.5-2.05-1.5-.7 0-1.35.15-1.9.45V1.4c.7-.35 1.5-.55 2.35-.55Z" transform="rotate(60)" />
            <path d="M0-4.2c2.3 0 3.8 1.35 3.8 3.1 0 1.1-.55 2-1.45 2.55.95.45 1.55 1.35 1.55 2.45 0 2.2-2.05 3.6-4.9 3.6-.85 0-1.55-.15-2.2-.4v-1.35c.6.3 1.3.45 2.05.45 1.65 0 2.65-.75 2.65-1.85 0-1.05-.85-1.65-2.35-1.65h-1.05V5.35h1c1.35 0 2.15-.6 2.15-1.55 0-.9-.8-1.5-2.05-1.5-.7 0-1.35.15-1.9.45V1.4c.7-.35 1.5-.55 2.35-.55Z" transform="rotate(120)" />
            <path d="M0-4.2c2.3 0 3.8 1.35 3.8 3.1 0 1.1-.55 2-1.45 2.55.95.45 1.55 1.35 1.55 2.45 0 2.2-2.05 3.6-4.9 3.6-.85 0-1.55-.15-2.2-.4v-1.35c.6.3 1.3.45 2.05.45 1.65 0 2.65-.75 2.65-1.85 0-1.05-.85-1.65-2.35-1.65h-1.05V5.35h1c1.35 0 2.15-.6 2.15-1.55 0-.9-.8-1.5-2.05-1.5-.7 0-1.35.15-1.9.45V1.4c.7-.35 1.5-.55 2.35-.55Z" transform="rotate(180)" />
            <path d="M0-4.2c2.3 0 3.8 1.35 3.8 3.1 0 1.1-.55 2-1.45 2.55.95.45 1.55 1.35 1.55 2.45 0 2.2-2.05 3.6-4.9 3.6-.85 0-1.55-.15-2.2-.4v-1.35c.6.3 1.3.45 2.05.45 1.65 0 2.65-.75 2.65-1.85 0-1.05-.85-1.65-2.35-1.65h-1.05V5.35h1c1.35 0 2.15-.6 2.15-1.55 0-.9-.8-1.5-2.05-1.5-.7 0-1.35.15-1.9.45V1.4c.7-.35 1.5-.55 2.35-.55Z" transform="rotate(240)" />
            <path d="M0-4.2c2.3 0 3.8 1.35 3.8 3.1 0 1.1-.55 2-1.45 2.55.95.45 1.55 1.35 1.55 2.45 0 2.2-2.05 3.6-4.9 3.6-.85 0-1.55-.15-2.2-.4v-1.35c.6.3 1.3.45 2.05.45 1.65 0 2.65-.75 2.65-1.85 0-1.05-.85-1.65-2.35-1.65h-1.05V5.35h1c1.35 0 2.15-.6 2.15-1.55 0-.9-.8-1.5-2.05-1.5-.7 0-1.35.15-1.9.45V1.4c.7-.35 1.5-.55 2.35-.55Z" transform="rotate(300)" />
          </g>
        </svg>
      );
    case "claude":
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden>
          <g stroke="var(--pv-claude)" strokeWidth="1.55" strokeLinecap="round">
            {CLAUDE_RAYS.map((deg) => (
              <line
                key={deg}
                x1="8"
                y1="8"
                x2="8"
                y2="2.35"
                transform={`rotate(${deg} 8 8)`}
              />
            ))}
          </g>
        </svg>
      );
    case "antigravity":
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden>
          <path
            fill="none"
            stroke="var(--pv-antigravity)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 12.5c3-4.5 7-4.5 10 0"
          />
          <path
            fill="var(--pv-antigravity)"
            d="M8 2.75 11.25 7.25H4.75L8 2.75Z"
          />
          <circle cx="8" cy="11" r="1.35" fill="var(--pv-antigravity)" />
          <path
            fill="none"
            stroke="var(--pv-antigravity)"
            strokeWidth="1.2"
            strokeLinecap="round"
            d="M5.5 9.25 8 7.5 10.5 9.25"
          />
        </svg>
      );
    case "grok":
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden>
          <circle
            cx="8"
            cy="8"
            r="5.75"
            fill="none"
            stroke="var(--pv-grok)"
            strokeWidth="1.45"
          />
          <path
            fill="none"
            stroke="var(--pv-grok)"
            strokeWidth="1.65"
            strokeLinecap="round"
            d="M4.25 4.25 11.75 11.75"
          />
          <path
            fill="none"
            stroke="var(--pv-grok)"
            strokeWidth="1.65"
            strokeLinecap="round"
            d="M11.75 4.25 4.25 11.75"
          />
        </svg>
      );
    default:
      return (
        <svg width={s} height={s} viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="5" fill="var(--sh-muted)" />
        </svg>
      );
  }
}

export function ProviderFilterIcon({
  provider,
  active,
  onClick,
}: {
  provider: ProviderId | "all";
  active: boolean;
  onClick: () => void;
}) {
  const label = provider === "all" ? "全部" : provider;
  return (
    <button
      type="button"
      className={`pv-filter ${active ? "active" : ""}`}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      {provider === "all" ? (
        <span className="pv-all">∗</span>
      ) : (
        <ProviderGlyph provider={provider} size={12} />
      )}
    </button>
  );
}