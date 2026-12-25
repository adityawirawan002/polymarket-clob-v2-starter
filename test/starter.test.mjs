import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_BUILDER_CODE,
  DEFAULT_CLOB_V2_DOMAIN,
  DEFAULT_MAKER_FEE_BPS,
  DEFAULT_TAKER_FEE_BPS,
  EIP712_CLOB_V2_TYPES,
  buildUnsignedClobV2Order,
  calculateBuilderFee,
  computeClobV2Amounts,
  computeQuarterKellyStake,
  createClobV2Client,
  fetchBuilderConfig,
  fetchLiveSignals,
  fetchTopWhales,
  fetchTradeContext,
} from "../src/clobV2Client.mjs";

test("Quarter-Kelly stake sizing follows binary Kelly formula and respects caps", () => {
  // price=0.50, winProb=0.60 => fullKelly = 0.10 / 0.50 = 0.20, quarterKelly = 0.05 => $50 on $1000
  const res = computeQuarterKellyStake({
    bankrollUsd: 1000,
    marketPrice: 0.5,
    winProb: 0.6,
    kellyFraction: 0.25,
  });
  assert.equal(res.fullKellyFraction, 0.2);
  assert.equal(res.appliedFraction, 0.05);
  assert.equal(res.stakeUsd, 50);
  assert.equal(res.shares, 100);

  // Clamped by maxUsdPerTrade
  const capped = computeQuarterKellyStake({
    bankrollUsd: 1000,
    marketPrice: 0.5,
    winProb: 0.6,
    maxUsdPerTrade: 20,
  });
  assert.equal(capped.stakeUsd, 20);
  assert.equal(capped.shares, 40);

  // Negative edge returns 0
  const noEdge = computeQuarterKellyStake({
    bankrollUsd: 1000,
    marketPrice: 0.65,
    winProb: 0.6,
  });
  assert.equal(noEdge.stakeUsd, 0);
  assert.equal(noEdge.shares, 0);
});

test("computeClobV2Amounts calculates exact 6-decimal atomic maker/taker amounts", () => {
  const buy = computeClobV2Amounts({
    side: "BUY",
    price: 0.42,
    usd: 21,
    tickSize: "0.01",
  });
  assert.equal(buy.side, "BUY");
  assert.equal(buy.sideInt, 0);
  assert.equal(buy.shares, 50);
  assert.equal(buy.notionalUsd, 21);
  assert.equal(buy.makerAmount, "21000000");
  assert.equal(buy.takerAmount, "50000000");

  const sell = computeClobV2Amounts({
    side: "SELL",
    price: 0.42,
    shares: 50,
    tickSize: "0.01",
  });
  assert.equal(sell.side, "SELL");
  assert.equal(sell.sideInt, 1);
  assert.equal(sell.makerAmount, "50000000");
  assert.equal(sell.takerAmount, "21000000");
});

test("calculateBuilderFee distinguishes maker (5 bps) vs taker (15 bps)", () => {
  const maker = calculateBuilderFee({ notionalUsd: 100, orderType: "GTC" });
  assert.equal(maker.feeRole, "maker");
  assert.equal(maker.feeBps, DEFAULT_MAKER_FEE_BPS);
  assert.equal(maker.feePct, "0.05%");
  assert.equal(maker.estimatedFeeUsd, 0.05);

  const taker = calculateBuilderFee({ notionalUsd: 100, orderType: "FAK" });
  assert.equal(taker.feeRole, "taker");
  assert.equal(taker.feeBps, DEFAULT_TAKER_FEE_BPS);
  assert.equal(taker.feePct, "0.15%");
  assert.equal(taker.estimatedFeeUsd, 0.15);
});

test("buildUnsignedClobV2Order builds compliant EIP-712 payload with configurable builderCode", () => {
  const customBuilder = `0x${"ab".repeat(32)}`;
  const order = buildUnsignedClobV2Order({
    tokenId: "520992290388663569060901589267114718505121323498338591564515178731423137792",
    side: "BUY",
    price: 0.32,
    usd: 16,
    orderType: "FAK",
    maker: "0x4bff30af91642dc7d2b19a8664378fe55c45fc26",
    salt: "123456789",
    timestampMs: 1798226152000,
    builderCode: customBuilder,
    takerFeeBps: 15,
    makerFeeBps: 5,
  });

  assert.equal(order.protocol, "clob-v2");
  assert.equal(order.nonCustodial, true);
  assert.deepEqual(order.typedData.types, EIP712_CLOB_V2_TYPES);
  assert.deepEqual(order.typedData.domain, DEFAULT_CLOB_V2_DOMAIN);
  assert.equal(order.typedData.primaryType, "Order");
  assert.equal(order.typedData.message.builder, customBuilder);
  assert.equal(order.typedData.message.salt, "123456789");
  assert.equal(order.typedData.message.timestamp, "1798226152000");
  assert.equal(order.typedData.message.makerAmount, "16000000");
  assert.equal(order.typedData.message.takerAmount, "50000000");
  assert.equal(order.fee.feeBps, 15);
  assert.equal(order.fee.estimatedFeeUsd, 0.024);

  // Default builderCode matches Sharp verified builder code
  const defaultOrder = buildUnsignedClobV2Order({
    tokenId: "1234567890",
    price: 0.5,
    usd: 10,
  });
  assert.equal(defaultOrder.typedData.message.builder, DEFAULT_BUILDER_CODE);
});

test("buildUnsignedClobV2Order enforces minimum order size and input validation", () => {
  assert.throws(
    () =>
      buildUnsignedClobV2Order({
        tokenId: "12345",
        price: 0.5,
        usd: 1,
        minOrderSize: 5,
      }),
    /below market minimum/
  );
  assert.throws(
    () =>
      buildUnsignedClobV2Order({
        tokenId: "not-a-number",
        price: 0.5,
        usd: 10,
      }),
    /Invalid Polymarket CLOB tokenId/
  );
});

test("createClobV2Client supports custom fetchImpl for offline deterministic tests", async () => {
  const seen = [];
  const client = createClobV2Client({
    baseUrl: "https://example.test",
    fetchImpl: async (url) => {
      seen.push(url);
      return new Response(
        JSON.stringify({
          ok: true,
          protocol: "clob-v2",
          chainId: 137,
          builderCode: DEFAULT_BUILDER_CODE,
          takerFeeBps: 15,
          makerFeeBps: 5,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  });

  const cfg = await client.getBuilderConfig();
  assert.equal(cfg.builderCode, DEFAULT_BUILDER_CODE);
  assert.equal(seen[0], "https://example.test/api/builder/config");
});

const skipLive = process.env.SKIP_LIVE === "1";

test("live read-only smoke test against https://sharp.monis.dpdns.org", { skip: skipLive }, async () => {
  const [cfg, signals, whales] = await Promise.all([
    fetchBuilderConfig(),
    fetchLiveSignals({ limit: 5 }),
    fetchTopWhales({ limit: 5, timePeriod: "week" }),
  ]);

  assert.equal(cfg.ok, true);
  assert.equal(cfg.protocol, "clob-v2");
  assert.equal(cfg.chainId, 137);
  assert.equal(cfg.builderCode, DEFAULT_BUILDER_CODE);
  assert.equal(cfg.takerFeeBps, 15);
  assert.equal(cfg.makerFeeBps, 5);

  assert.equal(signals.ok, true);
  assert.ok(Array.isArray(signals.signals) && signals.signals.length > 0);
  const liveSig = signals.signals.find((s) => s.slug && s.tokenId);
  assert.ok(liveSig, "expected at least one signal with slug and tokenId");

  assert.equal(whales.ok, true);
  assert.ok(
    Array.isArray(whales.whales) &&
      (whales.whales.length > 0 || whales.degraded === true),
  );

  const ctx = await fetchTradeContext({ slug: liveSig.slug });
  assert.equal(ctx.ok, true);
  assert.ok(ctx.assetId && /^\d+$/.test(ctx.assetId));
  assert.equal(ctx.domain?.chainId, 137);

  const refPrice = ctx.bestAsk ?? ctx.midpoint ?? liveSig.price ?? 0.5;
  const minUsd = Math.ceil(Number(ctx.minOrderSize || 5) * refPrice * 100) / 100 + 1;
  const unsigned = buildUnsignedClobV2Order({
    tokenId: ctx.assetId,
    price: refPrice,
    usd: Math.max(minUsd, 10),
    orderType: "GTC",
    builderConfig: cfg,
    tradeContext: ctx,
  });

  assert.equal(unsigned.nonCustodial, true);
  assert.equal(unsigned.typedData.message.builder, cfg.builderCode);
  assert.equal(unsigned.typedData.domain.verifyingContract, ctx.domain.verifyingContract);
});
