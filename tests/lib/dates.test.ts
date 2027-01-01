import { describe, expect, it } from "vitest";
import { addDays, dueLabel, formatRange } from "../../lib/dates";

describe("date display (fixed UTC days)", () => {
  it("formats ranges without a time-zone shift", () => {
    expect(formatRange("2026-06-06", "2026-06-08", "2026-06-01")).toBe("6 Jun – 8 Jun");
    expect(formatRange("2027-01-02", "2027-01-02", "2026-12-30")).toBe("2 Jan 2027");
  });
  it("says when a loan is due", () => {
    expect(dueLabel("2026-06-05", "2026-06-05")).toBe("Due back today");
    expect(dueLabel("2026-06-06", "2026-06-05")).toBe("Due back tomorrow");
    expect(dueLabel("2026-06-09", "2026-06-05")).toBe("Due back in 4 days");
    expect(dueLabel("2026-06-04", "2026-06-05")).toBe("1 day overdue");
    expect(dueLabel("2026-06-02", "2026-06-05")).toBe("3 days overdue");
  });
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});
