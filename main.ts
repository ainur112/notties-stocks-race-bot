// xStocks race entry: buy the universe once at the start of the scored window, hold to the end.
//
// The window nobody has seen prices on is the whole ranking, so the safest edge is to be long the
// tape and pay the entry once: a passive long keeps every later fee, slippage and price-impact hit
// out of the way. Pass it only if the dev window says the same.
//
//   - When: the first batch of the scored window that has a close for at least one symbol. Orders
//     sent while warming up are refused and never retried, so it waits for warmingUp to clear.
//     One shot: after the first reply it never trades again, and the replay flattens at the end.
//   - What: the symbols priced on that batch, in universe order, the first n of them, where
//     n = min(count, caps.max_open_positions, caps.max_orders_per_bar).
//   - Size: cash/n, capped at caps.max_weight_bps of equity, the same slice for each, truncated, so
//     the buys never overspend the cash and none passes the weight cap. Under the fee minimum it
//     stays out. Slippage is left wide open: the point is to own the universe, not to time a fill.
import { BPS, runBars, type BuyInput } from './vendor/makefun-bars.ts';

/** No slippage cap at all: a hold entry takes the next open whatever it is. */
const NO_SLIP_CAP_BPS = 9_900; // 99%: effectively open, still refuses a garbage open

let entered = false;

await runBars({
  onBatch(state) {
    if (entered || state.warmingUp) return [];
    const { caps, fees } = state.hello;
    // Only symbols with a close can be ordered at all; a buy without one is a no_bar refusal.
    const priced = state.hello.symbols.map((s) => s.symbol).filter((symbol) => state.close(symbol) !== null);
    if (priced.length === 0) return [];
    const n = Math.min(priced.length, caps.max_open_positions, caps.max_orders_per_bar);
    const even = state.cash / BigInt(n);
    const weightCap = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
    const slice = even < weightCap ? even : weightCap;
    if (slice < BigInt(fees.min_notional_quote_units)) return [];
    entered = true;
    return priced.slice(0, n).map((symbol): BuyInput => ({
      side: 'buy',
      symbol,
      notional_quote_units: slice,
      max_slippage_bps: NO_SLIP_CAP_BPS,
    }));
  },
});
