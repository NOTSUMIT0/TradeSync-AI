import type { AppSettings } from "@/types";

export const UI_PREFS_KEY = "tradesync-ai:ui-prefs:v1";
export const READ_NOTIFICATIONS_KEY = "tradesync-ai:read-notifications:v1";

export const DEFAULT_NOTIFICATIONS: AppSettings["notifications"] = {
  exceptionAlerts: true,
  documentProcessing: true,
  dailyDigest: false,
  email: false,
  desktop: true,
};

export const DEFAULT_APPLICATION: AppSettings["application"] = {
  density: "comfortable",
  animations: true,
};

export const DEFAULT_SETTINGS: AppSettings = {
  profile: {
    name: "",
    email: "",
    role: "analyst",
    team: "Operations",
  },
  notifications: DEFAULT_NOTIFICATIONS,
  riskThresholds: { high: 70, critical: 85 },
  tolerances: {
    pricePct: 0.1,
    quantityUnits: 0,
    settlementDays: 0,
    tradeDateDays: 0,
  },
  workflow: {
    autoAssign: false,
    requireDualApproval: true,
    autoEscalateHours: 24,
  },
  application: DEFAULT_APPLICATION,
};

export function loadUiPreferences(): Pick<
  AppSettings,
  "notifications" | "application"
> {
  if (typeof window === "undefined") {
    return {
      notifications: { ...DEFAULT_NOTIFICATIONS },
      application: { ...DEFAULT_APPLICATION },
    };
  }
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) {
      return {
        notifications: { ...DEFAULT_NOTIFICATIONS },
        application: { ...DEFAULT_APPLICATION },
      };
    }
    const parsed = JSON.parse(raw) as Partial<
      Pick<AppSettings, "notifications" | "application">
    >;
    return {
      notifications: {
        ...DEFAULT_NOTIFICATIONS,
        ...parsed.notifications,
      },
      application: {
        ...DEFAULT_APPLICATION,
        ...parsed.application,
      },
    };
  } catch {
    return {
      notifications: { ...DEFAULT_NOTIFICATIONS },
      application: { ...DEFAULT_APPLICATION },
    };
  }
}

export function saveUiPreferences(
  prefs: Pick<AppSettings, "notifications" | "application">,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Browser storage can be unavailable; preferences remain in memory.
  }
}

export function loadReadNotificationIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(READ_NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function saveReadNotificationIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      READ_NOTIFICATIONS_KEY,
      JSON.stringify(ids.slice(-300)),
    );
  } catch {
    // Ignore storage failures.
  }
}
