import type { ActiveTab, ChannelType, DiscrepancyType } from "@/lib/types";

const SAR_FORMATTER = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const WHOLE_FORMATTER = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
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

export function formatWholeMoney(amount: number): string {
  return `${WHOLE_FORMATTER.format(Math.round(amount))} SAR`;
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
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatShortDay(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatRelativeAge(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs)) return "";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatDelayReason(reason: string | null | undefined): string {
  if (!reason) return "—";
  const words = reason.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function formatDiscrepancyLabel(type: DiscrepancyType): string {
  switch (type) {
    case "OVERCHARGED_DUPLICATE":
      return "Duplicate charge";
    case "UNDERPAID":
      return "Underpaid";
    case "UNPAID":
      return "Unpaid";
  }
}

export function formatChannelName(channel: ChannelType | string): string {
  switch (channel) {
    case "noon":
      return "Noon";
    case "amazon":
      return "Amazon";
    case "website":
      return "Website";
    default:
      return channel.charAt(0).toUpperCase() + channel.slice(1);
  }
}

export function formatOrderStatus(status: string): string {
  if (!status) return "—";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function formatTabTitle(tab: ActiveTab): string {
  switch (tab) {
    case "overview":
      return "Overview";
    case "discrepancies":
      return "Payment Discrepancies";
    case "delays":
      return "SLA Delays";
    case "orders":
      return "Orders";
    case "inventory":
      return "Inventory";
    case "reviews":
      return "Review Queue";
  }
}

export function formatToolLabel(toolName: string): string {
  switch (toolName) {
    case "get_daily_ops_summary":
      return "Daily Operations Summary";
    case "get_payment_discrepancies":
      return "Payment Discrepancies Query";
    case "get_delayed_orders":
      return "Delayed Orders & SLA Query";
    case "get_low_stock_items":
      return "Low-Stock Inventory Query";
    case "propose_manual_review":
      return "Propose Manual Review";
    default:
      return toolName;
  }
}

export function containsArabic(text: string): boolean {
  return ARABIC_CHAR_REGEX.test(text);
}
