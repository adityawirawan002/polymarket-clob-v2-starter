# `polymarket-clob-v2-starter`

Zero-dependency ESM + TypeScript starter kit and live browser playground for **non-custodial Polymarket CLOB V2** order construction, live whale signal feeds, orderbook inspection, and Quarter-Kelly binary stake sizing.

[![Live EIP-712 Playground](https://img.shields.io/badge/Live%20Playground-GitHub%20Pages-00d395?style=for-the-badge)](https://adityawirawan002.github.io/polymarket-clob-v2-starter/)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-38bdf8?style=for-the-badge)](./package.json)
[![Non-Custodial CLOB V2](https://img.shields.io/badge/Polymarket-CLOB%20V2%20EIP--712-8b5cf6?style=for-the-badge)](https://sharp.monis.dpdns.org/?src=clob-starter)

**Live Interactive Playground:** [https://adityawirawan002.github.io/polymarket-clob-v2-starter/](https://adityawirawan002.github.io/polymarket-clob-v2-starter/)

---

## Features

- **Zero Runtime Dependencies**: Native ESM (`fetch`) + full TypeScript `.d.ts` declarations (`Node.js >= 18.17`, Cloudflare Workers, Deno, Bun, browsers).
- **100% Non-Custodial EIP-712 CLOB V2 Builder**: Constructs unsigned `Polymarket CTF Exchange` (`version: "3"`, `chainId: 137`) EIP-712 `Order` payloads locally — private keys never touch this SDK or any remote API.
- **Live Market & Whale Context**: Typed helpers for `/api/signals`, `/api/leaderboard/whales`, `/api/trade/context`, `/api/wallet/mirror`, and `/api/builder/config` on [Sharp (`sharp.monis.dpdns.org`)](https://sharp.monis.dpdns.org/?src=clob-starter).
- **Quarter-Kelly Binary Sizing**: Deterministic `computeQuarterKellyStake()` with bankroll and per-trade caps plus exact tick-precision 6-decimal atomic `makerAmount` / `takerAmount` conversion.
- **Configurable Builder Attribution**: Defaults to Sharp's active CLOB V2 builder code (`0xa5fb30003b1d2a747f6bfe19a75976b0ef9641641d351e20ee205c81adad1a88`, `15 bps taker / 5 bps maker`) and accepts any custom `bytes32` builder code or fee config.

---

## Quick Start

```bash
git clone https://github.com/adityawirawan002/polymarket-clob-v2-starter.git
cd polymarket-clob-v2-starter

# Run offline unit tests + live read-only smoke test
npm test

# Build a live unsigned Polymarket CLOB V2 EIP-712 order from the top live signal
npm run example
```

### Programmatic Usage (ESM / TypeScript)

```ts
import { createClobV2Client } from "./src/clobV2Client.mjs";

const client = createClobV2Client();

const [builderConfig, signals] = await Promise.all([
  client.getBuilderConfig(),
  client.getSignals({ limit: 5 }),
]);

const market = signals.signals[0];
const context = await client.getTradeContext({ slug: market.slug });

const kelly = client.computeQuarterKellyStake({
  bankrollUsd: 500,
  marketPrice: context.bestAsk ?? market.price,
  edgeBps: 300,
  kellyFraction: 0.25,
  maxUsdPerTrade: 50,
});

const unsigned = client.buildUnsignedOrder({
  tokenId: context.assetId,
  side: "BUY",
  price: context.bestAsk ?? context.midpoint,
  usd: Math.max(kelly.stakeUsd, 10),
  orderType: "GTC",
  builderConfig,
  tradeContext: context,
});

console.log(unsigned.typedData); // Sign locally with MetaMask, Rabby, Safe, or viem/ethers
```

---

## Transparent Non-Custodial Builder Fee Disclosure

All market reads, whale leaderboards, orderbook depth queries, Quarter-Kelly sizing, and unsigned EIP-712 payload builds are **100% free** and **non-custodial**.

When you sign and execute an order attributed to Sharp's Polymarket CLOB V2 builder code (`0xa5fb30003b1d2a747f6bfe19a75976b0ef9641641d351e20ee205c81adad1a88`), Polymarket's CLOB V2 protocol applies a transparent builder fee **only on filled trades**:

- **Taker fills (`FAK` / `FOK`):** **15 bps (0.15%)**
- **Maker fills (`GTC` / `GTD`):** **5 bps (0.05%)**
- **Custody:** Zero. Private keys never leave your wallet or local machine. You can override `builderCode`, `takerFeeBps`, and `makerFeeBps` via `createClobV2Client(...)` or `buildUnsignedClobV2Order(...)`.

---

## Ecosystem & Related Tools

- **Live Web Terminal & Copy-Trading:** [sharp.monis.dpdns.org](https://sharp.monis.dpdns.org/?src=clob-starter)
- **Node CLI & Stdio MCP:** `npx @moni73/sharp-poly-cli@1.4.2` ([npm](https://www.npmjs.com/package/@moni73/sharp-poly-cli))
- **Multi-Rail AI Agent Toolpack (Node/TS):** [`@moni73/defi-agent-tools@1.3.1`](https://github.com/adityawirawan002/defi-agent-tools) (`npm i @moni73/defi-agent-tools@1.3.1`)
- **Companion MCP & Swap Widget:** [`@moni73/solana-rug-swap-mcp@1.0.2`](https://www.npmjs.com/package/@moni73/solana-rug-swap-mcp) · [`@moni73/swap-widget@1.1.0`](https://www.npmjs.com/package/@moni73/swap-widget)
- **Live Hugging Face Open Datasets (2):** [Moni73/polymarket-whale-uma-perps-snapshot](https://huggingface.co/datasets/Moni73/polymarket-whale-uma-perps-snapshot) · [Moni73/solana-rug-safety-and-defi-funding-snapshot](https://huggingface.co/datasets/Moni73/solana-rug-safety-and-defi-funding-snapshot)
- **Python Whale Copy-Trading Bot:** [`polymarket-copy-trading-bot`](https://github.com/adityawirawan002/polymarket-copy-trading-bot)
- **Zero-Server Discord/Telegram Alert Bot:** [`polymarket-whale-alert-bot`](https://github.com/adityawirawan002/polymarket-whale-alert-bot)

## License

MIT — see [LICENSE](./LICENSE).
