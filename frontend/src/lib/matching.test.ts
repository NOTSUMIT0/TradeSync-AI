import { describe, expect, it } from "vitest";
import {
  EXCEPTION_CATEGORIES,
  RECOMMENDED_ACTIONS,
  computeRiskScore,
  getFieldStatusLabel,
  getPriority,
  getRiskLevel,
} from "@/lib/matching";

describe("risk helpers", () => {
  it("maps scores using the configured thresholds", () => {
    const thresholds = { high: 70, critical: 85 };

    expect(getRiskLevel(50, thresholds)).toBe("medium");
    expect(getRiskLevel(70, thresholds)).toBe("high");
    expect(getRiskLevel(85, thresholds)).toBe("critical");
    expect(getRiskLevel(20, thresholds)).toBe("low");
  });

  it("maps risk levels to operational priority", () => {
    expect(getPriority("critical")).toBe("P1");
    expect(getPriority("high")).toBe("P2");
    expect(getPriority("medium")).toBe("P3");
    expect(getPriority("low")).toBe("P4");
  });

  it("scores risk higher for critical categories and near settlement", () => {
    const farFuture = computeRiskScore("Price mismatch", 100_000, "2099-01-01");
    const nearSettlement = computeRiskScore(
      "Missing trade information",
      5_000_000,
      "2000-01-01",
    );
    expect(nearSettlement).toBeGreaterThan(farFuture);
    expect(nearSettlement).toBeLessThanOrEqual(99);
  });

  it("scores empty settlement dates without throwing", () => {
    expect(computeRiskScore("Unmatched confirmation", 10_000, "")).toBeGreaterThan(0);
  });
});

describe("label metadata", () => {
  it("exposes labels for every backend field status", () => {
    expect(getFieldStatusLabel("match")).toBe("Exact match");
    expect(getFieldStatusLabel("partial")).toBe("Within tolerance");
    expect(getFieldStatusLabel("mismatch")).toBe("Mismatch");
    expect(getFieldStatusLabel("missing")).toBe("Missing");
  });

  it("has recommended actions for every backend exception category", () => {
    EXCEPTION_CATEGORIES.forEach((category) => {
      expect(RECOMMENDED_ACTIONS[category]?.length).toBeGreaterThan(0);
    });
  });
});
