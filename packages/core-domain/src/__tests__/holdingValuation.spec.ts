import { describe, it, expect } from "vitest";
import { addRealized, sumValuedHoldings } from "../domain/services/holdingValuation";

type Holding = {
  id: string;
  valued?: {
    value: string;
    trustedValue: string | null;
    costBasis: string | null;
  };
};

const valueOf = (h: Holding) => h.valued;

describe("sumValuedHoldings", () => {
  it("sums equity and cost basis exactly and derives unrealized from matched trusted sums", () => {
    const totals = sumValuedHoldings(
      [
        { id: "a", valued: { value: "0.10", trustedValue: "0.10", costBasis: "0.05" } },
        { id: "b", valued: { value: "0.20", trustedValue: "0.20", costBasis: "0.01" } },
        { id: "c" },
      ],
      valueOf,
    );

    expect(totals).toEqual({ equity: "0.30", costBasis: "0.06", unrealized: "0.24" });
  });

  it("keeps full decimal precision beyond what a float can hold", () => {
    const totals = sumValuedHoldings(
      [
        {
          id: "a",
          valued: {
            value: "9007199254740993.01",
            trustedValue: "9007199254740993.01",
            costBasis: "0",
          },
        },
        { id: "b", valued: { value: "0.01", trustedValue: "0.01", costBasis: "0" } },
      ],
      valueOf,
    );

    expect(totals.equity).toBe("9007199254740993.02");
  });

  it("excludes holdings the valuer leaves undefined instead of counting them as zero", () => {
    const totals = sumValuedHoldings(
      [{ id: "a", valued: { value: "10", trustedValue: "10", costBasis: "4" } }, { id: "b" }],
      valueOf,
    );

    expect(totals).toEqual({ equity: "10.00", costBasis: "4.00", unrealized: "6.00" });
  });

  it("does not round per holding before summing", () => {
    const totals = sumValuedHoldings(
      [
        { id: "a", valued: { value: "0.004", trustedValue: "0.004", costBasis: "0" } },
        { id: "b", valued: { value: "0.004", trustedValue: "0.004", costBasis: "0" } },
      ],
      valueOf,
    );

    expect(totals.equity).toBe("0.01");
  });

  it("returns zero totals for an empty valued set", () => {
    expect(sumValuedHoldings([], valueOf)).toEqual({
      equity: "0.00",
      costBasis: "0.00",
      unrealized: "0.00",
    });
    expect(sumValuedHoldings([{ id: "a" }], valueOf)).toEqual({
      equity: "0.00",
      costBasis: "0.00",
      unrealized: "0.00",
    });
  });

  it("matches PARTIAL holding unrealized PnL against trustedValue rather than full equity", () => {
    // 1 clean BTC @ 50,000 + 1 MISSING_PRICE BTC, live price 60,000 -> equity 120,000, trusted 60,000
    const totals = sumValuedHoldings(
      [
        {
          id: "btc",
          valued: {
            value: "120000.00",
            trustedValue: "60000.00",
            costBasis: "50000.00",
          },
        },
      ],
      valueOf,
    );

    expect(totals).toEqual({
      equity: "120000.00",
      costBasis: "50000.00",
      unrealized: "10000.00",
    });
  });

  it("retains UNTRUSTED holding in full equity without leaking its value into unrealized PnL", () => {
    // 1 clean ETH (cost 2,000, value 3,000) + 1 MISSING_FX_RATE SOL (value 3,000, untrusted)
    const totals = sumValuedHoldings(
      [
        {
          id: "eth",
          valued: {
            value: "3000.00",
            trustedValue: "3000.00",
            costBasis: "2000.00",
          },
        },
        {
          id: "sol",
          valued: {
            value: "3000.00",
            trustedValue: null,
            costBasis: null,
          },
        },
      ],
      valueOf,
    );

    expect(totals).toEqual({
      equity: "6000.00",
      costBasis: "2000.00",
      unrealized: "1000.00",
    });
  });

  it("withholds costBasis and unrealized as null (never 0) when all valued holdings are UNTRUSTED", () => {
    // 1,250 HBAR MISSING_PRICE at live price 0.20 -> equity 250.00, basis & unrealized null
    const totals = sumValuedHoldings(
      [
        {
          id: "hbar",
          valued: {
            value: "250.00",
            trustedValue: null,
            costBasis: null,
          },
        },
      ],
      valueOf,
    );

    expect(totals).toEqual({
      equity: "250.00",
      costBasis: null,
      unrealized: null,
    });
  });
});

describe("addRealized", () => {
  it("adds the realized figure to unrealized exactly when both are trustworthy", () => {
    expect(
      addRealized({ equity: "0", costBasis: "0", unrealized: "0.10" }, "0.20"),
    ).toBe("0.30");
  });

  it("returns null when unrealized PnL is null so untrusted open holdings never collapse to realized alone", () => {
    expect(
      addRealized({ equity: "250.00", costBasis: null, unrealized: null }, "50.00"),
    ).toBeNull();
  });

  it("returns null when realized PnL is null", () => {
    expect(
      addRealized({ equity: "100.00", costBasis: "80.00", unrealized: "20.00" }, null),
    ).toBeNull();
  });
});
