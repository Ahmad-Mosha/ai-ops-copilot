import type { ChannelType, DiscrepancyType } from "@/lib/types";

const SAR_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const COMPACT_FORMATTER = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF]/;

export function formatMoney(amount: number, withCurrency = true): string {
  const formatted = SAR_FORMATTER.format(amount);
  return withCurrency ? `${formatted} SAR` : formatted;
}

export function formatSignedDelta(delta: number): string {
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return `${sign}${SAR_FORMATTER.format(Math.abs(delta))} SAR`;
}

export function formatCompactMoney(amount: number): string {
  return `${COMPACT_FORMATTER.format(amount)} SAR`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatRelativeAge(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs)) return "";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatDelayReason(reason: string | null | undefined): string {
  if (!reason) return "—";
  return reason.replace(/_/g, " ");
}

export function formatDiscrepancyLabel(type: DiscrepancyType): string {
  switch (type) {
    case "OVERCHARGED_DUPLICATE":
      return "DUPLICATE CHARGE";
    case "UNDERPAID":
      return "UNDERPAID";
    case "UNPAID":
      return "UNPAID";
  }
}

export function channelMonogram(channel: ChannelType | string): string {
  switch (channel) {
    case "noon":
      return "N";
    case "amazon":
      return "A";
    case "website":
      return "W";
    default:
      return channel.slice(0, 1).toUpperCase();
  }
}

export function containsArabic(text: string): boolean {
  return ARABIC_CHAR_REGEX.test(text);
}
