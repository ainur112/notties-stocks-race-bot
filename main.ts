// ENTRY: one-shot long of the whole universe on the first scored bar, held to the close of the window.
//
// Why: the ranking is net PnL over 24h of prices nobody had, so the entry cost is paid once and nothing
// else is touched. Every additional round trip would pay 10 bps a side plus 5 bps of slippage plus pool
// impact, and a strategy fitted to the dev tape does not have to transfer to an unseen one.
//
// Rules honoured here: orders answered while state.warmingUp are refused and never retried, so the bot
// idles until the scored window opens; the universe is taken in hello order; each ticket is cash/n but
// never more than max_weight_bps of equity; a ticket under min_notional_quote_units is skipped; the
// slippage cap is ~open-ended because owning the universe matters more than the fill.

import { runBars } from './vendor/makefun-bars.ts';
import { BPS } from './vendor/makefun-bars.ts';
import type { BuyInput, BarsState } from './vendor/makefun-bars.ts';

// 99%: open enough to always fill, tight enough to refuse a broken open.
const SLIP_CAP_BPS = 9_900;
// One shot: cleared on the first reply that sends an order.
let fired = false;

function plan(state: BarsState): BuyInput[] {
  const symbols = state.hello.symbols;
  const maxOpen = state.hello.caps.max_open_positions;
  const maxOrders = state.hello.caps.max_orders_per_bar;
  const chargeable = symbols.filter((s) => state.close(s.symbol) !== null);
  const width = Math.min(chargeable.length, maxOpen, maxOrders);
  if (width <= 0) return [];
  const perTicket = state.cash / BigInt(width);
  const ceiling = (BigInt(state.hello.caps.max_weight_bps) * state.equity) / BPS;
  const ticket = perTicket < ceiling ? perTicket : ceiling;
  const floor = BigInt(state.hello.fees.min_notional_quote_units);
  if (ticket < floor) return [];
  const orders: BuyInput[] = [];
  for (const s of chargeable.slice(0, width)) {
    orders.push({ side: 'buy', symbol: s.symbol, notional_quote_units: ticket, max_slippage_bps: SLIP_CAP_BPS });
  }
  return orders;
}

await runBars({
  onBatch(state) {
    if (fired || state.warmingUp) return [];
    const orders = plan(state);
    if (orders.length === 0) return [];
    fired = true;
    return orders;
  },
});

// End of strategy. Market access, sizing caps and the bar loop all come from the vendored shim.
