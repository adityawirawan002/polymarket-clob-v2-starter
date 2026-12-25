#!/usr/bin/env node
/**
 * Zero-dependency runnable example:
 * 1. Fetches live Sharp CLOB V2 builder config & live whale signals.
 * 2. Fetches live orderbook context (/api/trade/context) for the top signal.
 * 3. Sizes the trade with Quarter-Kelly (0.25x) for a $500 bankroll.
 * 4. Builds a 100% non-custodial unsigned EIP-712 Polymarket CLOB V2 order JSON.
 */

import { createClobV2Client } from "../src/clobV2Client.mjs";

const client = createClobV2Client();

const [builderConfig, signalsRes] = await Promise.all([
  client.getBuilderConfig(),
  client.getSignals({ limit: 5 }),
]);

const signal = signalsRes.signals?.find((s) => s.slug && s.tokenId);
if (!signal) {
  throw new Error("No live signal with slug and tokenId returned by Sharp.");
}

const context = await client.getTradeContext({ slug: signal.slug });
const refPrice = context.bestAsk ?? context.midpoint ?? signal.price ?? 0.5;
const kelly = client.computeQuarterKellyStake({
  bankrollUsd: 500,
  marketPrice: refPrice,
  edgeBps: 300,
  kellyFraction: 0.25,
  maxUsdPerTrade: 50,
});

const minUsdNeeded = Math.ceil(Number(context.minOrderSize || 5) * refPrice * 100) / 100 + 0.05;
const orderUsd = Math.max(kelly.stakeUsd, minUsdNeeded, 10);

const unsignedOrder = client.buildUnsignedOrder({
  tokenId: context.assetId || signal.tokenId,
  side: "BUY",
  price: refPrice,
  usd: orderUsd,
  orderType: "GTC",
  builderConfig,
  tradeContext: context,
});

console.log(
  JSON.stringify(
    {
      market: {
        question: signal.question,
        slug: signal.slug,
        outcome: signal.outcome,
        bestBid: context.bestBid,
        bestAsk: context.bestAsk,
        spread: context.spread,
        tickSize: context.tickSize,
        minOrderSize: context.minOrderSize,
      },
      quarterKelly: kelly,
      unsignedOrder,
      quickTradeUrl: `https://sharp.monis.dpdns.org/?slug=${encodeURIComponent(signal.slug)}&src=clob-starter`,
    },
    null,
    2
  )
);
