import { computeCashRunwayForecast } from "../cashFlow";

const NOW = new Date(2026, 3, 15, 12);
const base = {
  currentBalance: 1000,
  monthlyIncome: null,
  paydayDay: null,
  cycleStartDate: "2026-04-08",
  balanceAsOf: "2026-04-15T11:00:00",
  transactions: [] as { amount: number; occurredAt: string; categoryId?: string | null }[],
  recurringExpenses: [] as {
    amount: number;
    frequency: "weekly" | "bi_weekly" | "monthly" | "quarterly" | "annually";
    isActive: boolean;
    startDate?: string | null;
    endDate?: string | null;
    categoryId?: string | null;
  }[],
  now: NOW,
};

describe("computeCashRunwayForecast", () => {
  it("waits until seven full observed days are available", () => {
    expect(computeCashRunwayForecast({ ...base, cycleStartDate: "2026-04-09" })).toMatchObject({
      sufficiency: "insufficient",
      observedDays: 6,
      averageSpendRunOutDate: null,
    });
  });

  it("requires a dated balance and subtracts recorded cash spending since that snapshot", () => {
    const missingDate = computeCashRunwayForecast({ ...base, balanceAsOf: null });
    expect(missingDate.sufficiency).toBe("balance-date-missing");
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 1000,
      balanceAsOf: "2026-04-08T09:00:00",
      transactions: [{ amount: 200, occurredAt: "2026-04-08T10:00:00" }],
    });
    expect(forecast.startingBalance).toBe(800);
    expect(computeCashRunwayForecast({ ...base, balanceAsOf: "2026-04-01T10:00:00" }).sufficiency).toBe("balance-outside-history");
  });

  it("uses pesewa arithmetic for exact average-spend depletion", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 1,
      balanceAsOf: "2026-04-15T11:00:00",
      transactions: Array.from({ length: 7 }, (_, day) => ({
        amount: 0.1,
        occurredAt: "2026-04-" + String(day + 8).padStart(2, "0") + "T10:00:00",
      })),
    });
    expect(forecast.averageSpendRunOutDate).toBe("2026-04-25");
  });

  it("returns average and highest observed daily spend paths", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 500,
      transactions: [
        { amount: 100, occurredAt: "2026-04-08T12:00:00" },
        { amount: 200, occurredAt: "2026-04-09T12:00:00" },
        { amount: 25, occurredAt: "2026-04-15T10:00:00" },
      ],
    });
    expect(forecast.sufficiency).toBe("ready");
    expect(forecast.averageSpendRunOutDate).toBe("2026-04-27");
    expect(forecast.highSpendRunOutDate).toBe("2026-04-18");
  });

  it("clips payday day 31 to month end and treats today's payday as already current", () => {
    expect(computeCashRunwayForecast({ ...base, paydayDay: 31, monthlyIncome: 2000 }).nextPaydayDate).toBe("2026-04-30");
    expect(computeCashRunwayForecast({ ...base, paydayDay: 15, monthlyIncome: 2000 }).nextPaydayDate).toBe("2026-05-15");
    expect(computeCashRunwayForecast({ ...base, paydayDay: 0, monthlyIncome: 2000 }).expectedIncome).toBeNull();
  });

  it("uses the Ghana budget day when the device is in another time zone", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      paydayDay: 15,
      monthlyIncome: 1000,
      now: new Date("2026-04-14T23:30:00-07:00"),
      balanceAsOf: "2026-04-15T06:00:00Z",
    });
    expect(forecast.nextPaydayDate).toBe("2026-05-15");
  });

  it("adds scheduled income on future paydays but excludes it when payday or income is missing", () => {
    const input = {
      ...base,
      currentBalance: 100,
      paydayDay: 20,
      monthlyIncome: 1000,
      transactions: [{ amount: 50, occurredAt: "2026-04-08T12:00:00" }],
    };
    expect(computeCashRunwayForecast(input).averageSpendRunOutDate).toBeNull();
    expect(computeCashRunwayForecast({ ...input, paydayDay: null }).averageSpendRunOutDate).toBe("2026-04-29");
    expect(computeCashRunwayForecast({ ...input, monthlyIncome: null }).expectedIncome).toBeNull();
    expect(computeCashRunwayForecast({ ...input, monthlyIncome: 0 }).expectedIncome).toBeNull();
  });

  it("applies scheduled expenses before income on the same payday", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      monthlyIncome: 1000,
      paydayDay: 20,
      recurringExpenses: [{ amount: 150, frequency: "monthly", isActive: true, startDate: "2026-03-20" }],
    });
    expect(forecast.averageSpendRunOutDate).toBe("2026-04-20");
  });

  it("schedules monthly recurring costs using the start day, clipped to month end", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 150,
      recurringExpenses: [{ amount: 200, frequency: "monthly", isActive: true, startDate: "2026-03-31" }],
    });
    expect(forecast.averageSpendRunOutDate).toBe("2026-04-30");
    expect(forecast.recurringExpenseCount).toBe(1);
  });

  it("supports weekly and bi-weekly anchors and stops after the end date", () => {
    const weekly = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      recurringExpenses: [{ amount: 50, frequency: "weekly", isActive: true, startDate: "2026-04-09", endDate: "2026-04-23" }],
    });
    expect(weekly.averageSpendRunOutDate).toBe("2026-04-23");

    const biWeekly = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      recurringExpenses: [{ amount: 50, frequency: "bi_weekly", isActive: true, startDate: "2026-04-02" }],
    });
    expect(biWeekly.averageSpendRunOutDate).toBe("2026-04-30");
  });

  it("keeps quarterly and annual anchors when their next occurrence is in range", () => {
    const quarterly = computeCashRunwayForecast({
      ...base,
      now: new Date(2026, 0, 1, 12),
      cycleStartDate: "2025-12-20",
      balanceAsOf: "2026-01-01T11:00:00",
      currentBalance: 100,
      recurringExpenses: [{ amount: 100, frequency: "quarterly", isActive: true, startDate: "2025-10-31" }],
    });
    expect(quarterly.averageSpendRunOutDate).toBe("2026-01-31");

    const annual = computeCashRunwayForecast({
      ...base,
      now: new Date(2026, 11, 15, 12),
      cycleStartDate: "2026-12-01",
      balanceAsOf: "2026-12-15T11:00:00",
      currentBalance: 100,
      recurringExpenses: [{ amount: 100, frequency: "annually", isActive: true, startDate: "2025-12-31" }],
    });
    expect(annual.averageSpendRunOutDate).toBe("2026-12-31");
  });

  it("does not schedule recurring costs before start, after end, or when inactive", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 500,
      recurringExpenses: [
        { amount: 200, frequency: "weekly", isActive: true, startDate: "2026-04-16", endDate: "2026-04-20" },
        { amount: 300, frequency: "weekly", isActive: false, startDate: "2026-04-16" },
      ],
    });
    expect(forecast.averageSpendRunOutDate).toBeNull();
    expect(forecast.recurringExpenseCount).toBe(1);
  });

  it("keeps ordinary transactions in the same category when date or amount differs", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      transactions: [{ amount: 500, occurredAt: "2026-04-08T12:00:00", categoryId: "rent" }],
      recurringExpenses: [{ amount: 50, frequency: "monthly", isActive: true, startDate: "2026-03-01", categoryId: "rent" }],
    });
    expect(forecast.averageSpendRunOutDate).toBe("2026-04-17");
    expect(forecast.highSpendRunOutDate).toBe("2026-04-16");
  });

  it("avoids counting an exact dated recurring transaction twice", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      transactions: [{ amount: 50, occurredAt: "2026-04-08T12:00:00", categoryId: "rent" }],
      recurringExpenses: [{ amount: 50, frequency: "monthly", isActive: true, startDate: "2026-04-08", categoryId: "rent" }],
    });
    expect(forecast.averageSpendRunOutDate).toBeNull();
    expect(forecast.highSpendRunOutDate).toBeNull();
  });

  it("excludes only one observed transaction for each matching scheduled occurrence", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      transactions: [
        { amount: 50, occurredAt: "2026-04-08T12:00:00", categoryId: "rent" },
        { amount: 50, occurredAt: "2026-04-08T14:00:00", categoryId: "rent" },
      ],
      recurringExpenses: [{ amount: 50, frequency: "monthly", isActive: true, startDate: "2026-04-08", categoryId: "rent" }],
    });
    expect(forecast.averageSpendRunOutDate).toBe("2026-04-29");
    expect(forecast.highSpendRunOutDate).toBe("2026-04-17");
  });

  it("ignores malformed, future, and non-positive transactions", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      transactions: [
        { amount: Number.NaN, occurredAt: "2026-04-08T12:00:00" },
        { amount: -50, occurredAt: "2026-04-09T12:00:00" },
        { amount: 900, occurredAt: "not a date" },
        { amount: 900, occurredAt: "2026-04-16T12:00:00" },
      ],
    });
    expect(forecast.averageSpendRunOutDate).toBeNull();
    expect(forecast.highSpendRunOutDate).toBeNull();
  });

  it("does not count savings allocations as cash spending", () => {
    const forecast = computeCashRunwayForecast({
      ...base,
      currentBalance: 100,
      transactions: [{ amount: 500, occurredAt: "2026-04-08T12:00:00", bucket: "savings" }],
    });
    expect(forecast.averageSpendRunOutDate).toBeNull();
  });

  it("reports an immediate runout for a zero or negative balance and caps the horizon", () => {
    expect(computeCashRunwayForecast({ ...base, currentBalance: 0 }).averageSpendRunOutDate).toBe("2026-04-15");
    expect(computeCashRunwayForecast({ ...base, paydayDay: 31 }).horizonDays).toBe(45);
  });
});
