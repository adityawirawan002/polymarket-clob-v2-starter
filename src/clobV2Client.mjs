/**
 * polymarket-clob-v2-starter
 *
 * Zero-dependency ESM + TypeScript starter kit for non-custodial Polymarket CLOB V2
 * market discovery, whale tracking, Quarter-Kelly binary stake sizing, and unsigned
 * EIP-712 CLOB V2 order payload construction.
 *
 * Private keys are never accepted, logged, or transmitted. All signing stays strictly
 * in the user's local wallet (MetaMask, Rabby, Safe, hardware wallet, or local signer).
 */

export const STARTER_VERSION = "1.0.0";
export const DEFAULT_SHARP_BASE_URL = "https://sharp.monis.dpdns.org";
export const DEFAULT_BUILDER_CODE =
  "0xa5fb30003b1d2a747f6bfe19a75976b0ef9641641d351e20ee205c81adad1a88";
export const DEFAULT_TAKER_FEE_BPS = 15;
export const DEFAULT_MAKER_FEE_BPS = 5;
export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
export const ZERO_BYTES32 = `0x${"0".repeat(64)}`;

export const DEFAULT_CLOB_V2_DOMAIN = Object.freeze({
  name: "Polymarket CTF Exchange",
  version: "3",
  chainId: 137,
  verifyingContract: "0xe3333700cA9d93003F00f0F71f8515005F6c00Aa",
});

export const EIP712_CLOB_V2_TYPES = Object.freeze({
  EIP712Domain: [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    { name: "verifyingContract", type: "address" },
  ],
  Order: [
    { name: "salt", type: "uint256" },
    { name: "maker", type: "address" },
    { name: "signer", type: "address" },
    { name: "tokenId", type: "uint256" },
    { name: "makerAmount", type: "uint256" },
    { name: "takerAmount", type: "uint256" },
    { name: "side", type: "uint8" },
    { name: "signatureType", type: "uint8" },
    { name: "timestamp", type: "uint256" },
    { name: "metadata", type: "bytes32" },
    { name: "builder", type: "bytes32" },
  ],
});

const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const BYTES32_RE = /^0x[0-9a-fA-F]{64}$/;
const DIGITS_RE = /^\d+$/;
const DEFAULT_TIMEOUT_MS = 20_000;
const USER_AGENT = `polymarket-clob-v2-starter/${STARTER_VERSION} (+https://github.com/adityawirawan002/polymarket-clob-v2-starter)`;

export class ClobV2ClientError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number | null, url?: string | null, payload?: unknown }} [meta]
   */
  constructor(message, meta = {}) {
    super(message);
    this.name = "ClobV2ClientError";
    this.status = meta.status ?? null;
    this.url = meta.url ?? null;
    this.payload = meta.payload ?? null;
  }
}

function normalizeBaseUrl(baseUrl) {
  return String(baseUrl || DEFAULT_SHARP_BASE_URL).replace(/\/+$/, "");
}

function buildUrl(baseUrl, path, query = {}) {
  const url = new URL(`${normalizeBaseUrl(baseUrl)}${path}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && String(value) !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function getJson(url, options = {}) {
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== "function") {
    throw new ClobV2ClientError(
      "Global fetch is unavailable. Use Node.js >=18.17 or pass options.fetchImpl."
    );
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const headers = { Accept: "application/json" };
  if (typeof window === "undefined") {
    headers["User-Agent"] = USER_AGENT;
  }

  let response;
  try {
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(timeoutMs)
        : undefined;
    response = await fetchFn(url, { method: "GET", headers, signal });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new ClobV2ClientError(`Network error requesting ${url}: ${reason}`, {
      url,
      payload: err,
    });
  }

  const raw = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ClobV2ClientError(
      `Invalid JSON from ${url} (HTTP ${response.status}): ${raw.slice(0, 200)}`,
      { status: response.status, url, payload: raw }
    );
  }

  if (!response.ok) {
    const detail =
      parsed && typeof parsed === "object" && "error" in parsed
        ? String(parsed.error)
        : raw.slice(0, 200);
    throw new ClobV2ClientError(`HTTP ${response.status} from ${url}: ${detail}`, {
      status: response.status,
      url,
      payload: parsed,
    });
  }

  return parsed;
}

function tickPrecision(tickSize) {
  const raw = String(tickSize ?? "0.01").trim();
  const map = {
    "0.1": [1, 2, 3],
    "0.01": [2, 2, 4],
    "0.001": [3, 2, 5],
    "0.0001": [4, 2, 6],
  };
  if (map[raw]) return map[raw];
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0 && n < 1) {
    const dec = Math.max(1, Math.min(4, Math.round(-Math.log10(n))));
    return [dec, 2, Math.min(6, dec + 2)];
  }
  return [2, 2, 4];
}

function floorDecimals(value, decimals) {
  const factor = 10 ** decimals;
  return Math.floor(Number(value) * factor + 1e-9) / factor;
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

function generateSalt() {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const buf = new Uint32Array(2);
    globalThis.crypto.getRandomValues(buf);
    const high = BigInt(buf[0] & 0xffff);
    const low = BigInt(buf[1]);
    return ((high << 32n) | low) + 1n;
  }
  return BigInt(Math.floor(Math.random() * 0xffffffffffff) + 1);
}

/**
 * Fetch live Polymarket CLOB V2 builder configuration and contract metadata.
 */
export async function fetchBuilderConfig(options = {}) {
  const url = buildUrl(options.baseUrl, "/api/builder/config");
  return getJson(url, options);
}

/**
 * Fetch live Sharp whale & multi-wallet cluster signals.
 */
export async function fetchLiveSignals(params = {}, options = {}) {
  const url = buildUrl(options.baseUrl ?? params.baseUrl, "/api/signals", {
    minUsd: params.minUsd,
    limit: params.limit,
    q: params.query ?? params.q,
  });
  return getJson(url, options);
}

/**
 * Fetch the live profitable Polymarket whale leaderboard.
 */
export async function fetchTopWhales(params = {}, options = {}) {
  const url = buildUrl(options.baseUrl ?? params.baseUrl, "/api/leaderboard/whales", {
    timePeriod: params.timePeriod ?? "week",
    sortBy: params.sortBy ?? "PNL",
    limit: params.limit ?? 15,
  });
  return getJson(url, options);
}

/**
 * Fetch live Polymarket CLOB V2 orderbook depth, tick size, min order size, and EIP-712 domain.
 */
export async function fetchTradeContext(params = {}, options = {}) {
  if (!params || (!params.slug && !params.tokenId && !params.conditionId)) {
    throw new TypeError("fetchTradeContext requires at least one of `slug`, `tokenId`, or `conditionId`.");
  }
  const url = buildUrl(options.baseUrl ?? params.baseUrl, "/api/trade/context", {
    slug: params.slug,
    tokenId: params.tokenId,
    conditionId: params.conditionId,
    side: params.side,
    sizeUsd: params.sizeUsd,
  });
  return getJson(url, options);
}

/**
 * Fetch live open positions for any Polymarket 0x wallet address.
 */
export async function fetchWalletMirror(params = {}, options = {}) {
  const wallet = typeof params === "string" ? params : params?.wallet ?? params?.address;
  if (!wallet || !EVM_ADDRESS_RE.test(String(wallet).trim())) {
    throw new TypeError("fetchWalletMirror requires a valid 0x EVM wallet address.");
  }
  const url = buildUrl(options.baseUrl ?? params?.baseUrl, "/api/wallet/mirror", {
    wallet: String(wallet).trim(),
    limit: typeof params === "object" ? params.limit : undefined,
    sortBy: typeof params === "object" ? params.sortBy : undefined,
  });
  return getJson(url, options);
}

/**
 * Compute binary-market Quarter-Kelly stake sizing (default 0.25x full Kelly).
 *
 * Full Kelly for a binary share priced at `p` paying `$1` on win:
 *   f* = (winProb - p) / (1 - p)
 */
export function computeQuarterKellyStake({
  bankrollUsd,
  marketPrice,
  winProb = null,
  edgeBps = 250,
  kellyFraction = 0.25,
  maxUsdPerTrade = null,
} = {}) {
  const bankroll = Number(bankrollUsd);
  const price = Number(marketPrice);
  const frac = Math.max(0, Math.min(1, Number(kellyFraction)));

  if (!Number.isFinite(bankroll) || bankroll <= 0 || !Number.isFinite(price) || price <= 0 || price >= 1) {
    return {
      fullKellyFraction: 0,
      appliedFraction: 0,
      assumedWinProb: Number.isFinite(price) ? price : 0,
      expectedEdgeBps: 0,
      stakeUsd: 0,
      shares: 0,
    };
  }

  const pWin =
    winProb !== null && winProb !== undefined
      ? Number(winProb)
      : Math.min(0.995, price + Number(edgeBps) / 10_000);

  if (!Number.isFinite(pWin) || pWin <= price || pWin >= 1) {
    return {
      fullKellyFraction: 0,
      appliedFraction: 0,
      assumedWinProb: roundTo(Math.max(0, Math.min(1, pWin || price)), 4),
      expectedEdgeBps: roundTo(((pWin || price) - price) * 10_000, 2),
      stakeUsd: 0,
      shares: 0,
    };
  }

  const fullKelly = (pWin - price) / (1 - price);
  const applied = fullKelly * frac;
  const cap =
    maxUsdPerTrade !== null && maxUsdPerTrade !== undefined && Number.isFinite(Number(maxUsdPerTrade))
      ? Math.min(Number(maxUsdPerTrade), bankroll)
      : bankroll;
  const stakeUsd = roundTo(Math.max(0, Math.min(bankroll * applied, cap)), 2);
  const shares = stakeUsd > 0 ? roundTo(stakeUsd / price, 2) : 0;

  return {
    fullKellyFraction: roundTo(fullKelly, 6),
    appliedFraction: roundTo(applied, 6),
    assumedWinProb: roundTo(pWin, 4),
    expectedEdgeBps: roundTo((pWin - price) * 10_000, 2),
    stakeUsd,
    shares,
  };
}

/**
 * Compute tick-rounded CLOB V2 price, shares, USD notional, and 6-decimal atomic amounts.
 */
export function computeClobV2Amounts({
  side = "BUY",
  price,
  usd = null,
  shares = null,
  tickSize = "0.01",
} = {}) {
  const [priceDec, sizeDec, amountDec] = tickPrecision(tickSize);
  const cleanPrice = floorDecimals(Number(price), priceDec);
  if (!Number.isFinite(cleanPrice) || cleanPrice <= 0 || cleanPrice >= 1) {
    throw new RangeError(`Price must be strictly between 0 and 1 (got ${price}).`);
  }

  let cleanShares;
  if (shares !== null && shares !== undefined) {
    cleanShares = floorDecimals(Number(shares), sizeDec);
  } else if (usd !== null && usd !== undefined) {
    cleanShares = floorDecimals(Number(usd) / cleanPrice, sizeDec);
  } else {
    throw new TypeError("Provide either `usd` or `shares` to compute CLOB V2 amounts.");
  }

  if (!Number.isFinite(cleanShares) || cleanShares <= 0) {
    throw new RangeError("Computed share quantity must be strictly positive.");
  }

  const cleanUsd = floorDecimals(cleanShares * cleanPrice, amountDec);
  const usdAtomic = Math.round(cleanUsd * 1_000_000);
  const sharesAtomic = Math.round(cleanShares * 1_000_000);
  const upperSide = String(side || "BUY").toUpperCase() === "SELL" ? "SELL" : "BUY";
  const sideInt = upperSide === "SELL" ? 1 : 0;

  return {
    side: upperSide,
    sideInt,
    price: cleanPrice,
    shares: cleanShares,
    notionalUsd: roundTo(cleanUsd, 4),
    makerAmount: String(upperSide === "BUY" ? usdAtomic : sharesAtomic),
    takerAmount: String(upperSide === "BUY" ? sharesAtomic : usdAtomic),
    tickSize: String(tickSize || "0.01"),
  };
}

/**
 * Compute transparent Polymarket CLOB V2 builder fee breakdown (15 bps taker / 5 bps maker default).
 */
export function calculateBuilderFee({
  notionalUsd,
  orderType = "GTC",
  takerFeeBps = DEFAULT_TAKER_FEE_BPS,
  makerFeeBps = DEFAULT_MAKER_FEE_BPS,
} = {}) {
  const normType = String(orderType || "GTC").toUpperCase();
  const isTaker = normType === "FAK" || normType === "FOK";
  const appliedBps = isTaker ? Number(takerFeeBps) : Number(makerFeeBps);
  const notional = Math.max(0, Number(notionalUsd) || 0);
  const estimatedFeeUsd = roundTo(notional * (appliedBps / 10_000), 6);

  return {
    orderType: normType,
    feeRole: isTaker ? "taker" : "maker",
    feeBps: appliedBps,
    feePct: `${(appliedBps / 100).toFixed(2)}%`,
    takerFeeBps: Number(takerFeeBps),
    makerFeeBps: Number(makerFeeBps),
    estimatedFeeUsd,
  };
}

/**
 * Construct a 100% non-custodial unsigned Polymarket CLOB V2 EIP-712 Order payload.
 *
 * Builder attribution defaults to Sharp's verified CLOB V2 builder code
 * (`0xa5fb30003b1d2a747f6bfe19a75976b0ef9641641d351e20ee205c81adad1a88`, 15 bps taker / 5 bps maker)
 * and is fully configurable via `builderCode`, `takerFeeBps`, and `makerFeeBps`.
 */
export function buildUnsignedClobV2Order({
  tokenId,
  side = "BUY",
  price = null,
  usd = null,
  shares = null,
  maker = ZERO_ADDRESS,
  signer = null,
  orderType = "GTC",
  signatureType = 0,
  builderCode = null,
  takerFeeBps = null,
  makerFeeBps = null,
  tickSize = null,
  minOrderSize = null,
  domain = null,
  salt = null,
  timestampMs = null,
  metadata = ZERO_BYTES32,
  builderConfig = null,
  tradeContext = null,
} = {}) {
  const tid = String(tokenId ?? tradeContext?.assetId ?? "").trim();
  if (!tid || !DIGITS_RE.test(tid)) {
    throw new TypeError(`Invalid Polymarket CLOB tokenId: ${tokenId}`);
  }

  const effectiveBuilderCode = String(
    builderCode ??
      tradeContext?.builder?.builderCode ??
      builderConfig?.builderCode ??
      DEFAULT_BUILDER_CODE
  )
    .trim()
    .toLowerCase();
  if (!BYTES32_RE.test(effectiveBuilderCode)) {
    throw new TypeError(`Invalid bytes32 builderCode: ${effectiveBuilderCode}`);
  }

  const cleanMeta = String(metadata || ZERO_BYTES32).trim().toLowerCase();
  if (!BYTES32_RE.test(cleanMeta)) {
    throw new TypeError(`Invalid bytes32 metadata: ${cleanMeta}`);
  }

  const signerAddr = String(signer || maker || ZERO_ADDRESS).trim();
  const makerAddr = String(maker || signerAddr || ZERO_ADDRESS).trim();
  if (!EVM_ADDRESS_RE.test(signerAddr)) {
    throw new TypeError(`Invalid signer EVM address: ${signerAddr}`);
  }
  if (!EVM_ADDRESS_RE.test(makerAddr)) {
    throw new TypeError(`Invalid maker EVM address: ${makerAddr}`);
  }

  const normOrderType = String(orderType || "GTC").toUpperCase();
  if (!["GTC", "GTD", "FOK", "FAK"].includes(normOrderType)) {
    throw new TypeError(`Unsupported orderType "${orderType}"; expected GTC, GTD, FOK, or FAK.`);
  }

  const sigType = Number(signatureType ?? 0);
  if (![0, 1, 2].includes(sigType)) {
    throw new TypeError(`Unsupported signatureType ${signatureType}; expected 0 (EOA), 1 (PolyProxy), or 2 (Safe).`);
  }

  const effectiveTickSize = String(tickSize ?? tradeContext?.tickSize ?? "0.01");
  const effectiveMinOrderSize = Number(minOrderSize ?? tradeContext?.minOrderSize ?? 5);

  const upperSide = String(side || "BUY").toUpperCase() === "SELL" ? "SELL" : "BUY";
  let effectivePrice = price;
  if (effectivePrice === null || effectivePrice === undefined) {
    effectivePrice =
      upperSide === "BUY"
        ? tradeContext?.bestAsk ?? tradeContext?.midpoint
        : tradeContext?.bestBid ?? tradeContext?.midpoint;
  }
  if (effectivePrice === null || effectivePrice === undefined) {
    throw new TypeError("Price is required when tradeContext does not supply bestBid/bestAsk/midpoint.");
  }

  const amounts = computeClobV2Amounts({
    side: upperSide,
    price: Number(effectivePrice),
    usd,
    shares,
    tickSize: effectiveTickSize,
  });

  if (Number.isFinite(effectiveMinOrderSize) && amounts.shares < effectiveMinOrderSize) {
    throw new RangeError(
      `Order size ${amounts.shares} shares is below market minimum (${effectiveMinOrderSize} shares).`
    );
  }

  const rawDomain =
    domain ?? tradeContext?.domain ?? builderConfig?.contracts?.v2 ?? DEFAULT_CLOB_V2_DOMAIN;
  const resolvedDomain = {
    name: String(rawDomain.name || DEFAULT_CLOB_V2_DOMAIN.name),
    version: String(rawDomain.version || DEFAULT_CLOB_V2_DOMAIN.version),
    chainId: Number(rawDomain.chainId || builderConfig?.chainId || DEFAULT_CLOB_V2_DOMAIN.chainId),
    verifyingContract: String(
      rawDomain.verifyingContract || DEFAULT_CLOB_V2_DOMAIN.verifyingContract
    ),
  };

  const resolvedTakerBps = Number(
    takerFeeBps ?? tradeContext?.builder?.takerFeeBps ?? builderConfig?.takerFeeBps ?? DEFAULT_TAKER_FEE_BPS
  );
  const resolvedMakerBps = Number(
    makerFeeBps ?? tradeContext?.builder?.makerFeeBps ?? builderConfig?.makerFeeBps ?? DEFAULT_MAKER_FEE_BPS
  );
  const fee = calculateBuilderFee({
    notionalUsd: amounts.notionalUsd,
    orderType: normOrderType,
    takerFeeBps: resolvedTakerBps,
    makerFeeBps: resolvedMakerBps,
  });

  const resolvedSalt = salt !== null && salt !== undefined ? String(salt) : generateSalt().toString();
  const resolvedTimestamp =
    timestampMs !== null && timestampMs !== undefined ? String(Math.trunc(Number(timestampMs))) : String(Date.now());

  const message = {
    salt: resolvedSalt,
    maker: makerAddr,
    signer: signerAddr,
    tokenId: tid,
    makerAmount: amounts.makerAmount,
    takerAmount: amounts.takerAmount,
    side: amounts.sideInt,
    signatureType: sigType,
    timestamp: resolvedTimestamp,
    metadata: cleanMeta,
    builder: effectiveBuilderCode,
  };

  const typedData = {
    types: EIP712_CLOB_V2_TYPES,
    domain: resolvedDomain,
    primaryType: "Order",
    message,
  };

  const disclosure =
    builderConfig?.disclosure ||
    `Non-custodial Polymarket CLOB V2 order routing. Client wallet signs EIP-712 orders locally; no private keys leave your machine. Transparent builder fee: ${(resolvedTakerBps / 100).toFixed(2)}% taker / ${(resolvedMakerBps / 100).toFixed(2)}% maker (${resolvedTakerBps}/${resolvedMakerBps} bps).`;

  return {
    protocol: "clob-v2",
    nonCustodial: true,
    orderType: normOrderType,
    summary: {
      tokenId: tid,
      side: amounts.side,
      price: amounts.price,
      shares: amounts.shares,
      notionalUsd: amounts.notionalUsd,
      tickSize: amounts.tickSize,
      minOrderSize: effectiveMinOrderSize,
      maker: makerAddr,
      signer: signerAddr,
    },
    fee,
    builder: {
      builderCode: effectiveBuilderCode,
      takerFeeBps: resolvedTakerBps,
      makerFeeBps: resolvedMakerBps,
      chainId: resolvedDomain.chainId,
      verifyingContract: resolvedDomain.verifyingContract,
    },
    typedData,
    disclosure,
  };
}

/**
 * Create a pre-configured Polymarket CLOB V2 client instance.
 */
export function createClobV2Client(config = {}) {
  const baseUrl = normalizeBaseUrl(config.baseUrl ?? DEFAULT_SHARP_BASE_URL);
  const builderCode = config.builderCode ?? DEFAULT_BUILDER_CODE;
  const takerFeeBps = config.takerFeeBps ?? DEFAULT_TAKER_FEE_BPS;
  const makerFeeBps = config.makerFeeBps ?? DEFAULT_MAKER_FEE_BPS;
  const fetchImpl = config.fetchImpl;
  const timeoutMs = config.timeoutMs;
  const netOpts = { baseUrl, fetchImpl, timeoutMs };

  return {
    baseUrl,
    builderCode,
    takerFeeBps,
    makerFeeBps,
    getBuilderConfig: () => fetchBuilderConfig(netOpts),
    getSignals: (params = {}) => fetchLiveSignals(params, netOpts),
    getTopWhales: (params = {}) => fetchTopWhales(params, netOpts),
    getTradeContext: (params = {}) => fetchTradeContext(params, netOpts),
    getWalletMirror: (params = {}) => fetchWalletMirror(params, netOpts),
    computeQuarterKellyStake,
    computeClobV2Amounts,
    calculateBuilderFee: (params = {}) =>
      calculateBuilderFee({ takerFeeBps, makerFeeBps, ...params }),
    buildUnsignedOrder: (params = {}) =>
      buildUnsignedClobV2Order({
        builderCode,
        takerFeeBps,
        makerFeeBps,
        ...params,
      }),
  };
}
