export const STARTER_VERSION: string;
export const DEFAULT_SHARP_BASE_URL: string;
export const DEFAULT_BUILDER_CODE: string;
export const DEFAULT_TAKER_FEE_BPS: number;
export const DEFAULT_MAKER_FEE_BPS: number;
export const ZERO_ADDRESS: string;
export const ZERO_BYTES32: string;

export interface ClobV2Domain {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: string;
}

export const DEFAULT_CLOB_V2_DOMAIN: Readonly<ClobV2Domain>;

export interface Eip712Field {
  name: string;
  type: string;
}

export const EIP712_CLOB_V2_TYPES: Readonly<{
  EIP712Domain: Eip712Field[];
  Order: Eip712Field[];
}>;

export interface RequestOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface BuilderConfigResponse {
  ok: boolean;
  service: string;
  version: string;
  protocol: string;
  chainId: number;
  builderCode: string;
  builderCodeActive: boolean;
  takerFeeBps: number;
  makerFeeBps: number;
  remoteRelayerSignerEnabled?: boolean;
  perpsBuilderAddress?: string;
  contracts: {
    v2: { version: string; verifyingContract: string };
    ctf?: { version: string; verifyingContract: string };
    ctfNegRisk?: { version: string; verifyingContract: string };
  };
  disclosure: string;
}

export interface SignalMarket {
  question: string;
  slug: string;
  liquidityUsd?: number;
  volume24hrUsd?: number;
  endDate?: string | null;
  outcomes?: string[];
  outcomePrices?: string[];
  clobTokenIds?: string[];
  positionIds?: string[];
  negRisk?: boolean;
}

export interface SharpSignal {
  id: string;
  kind: string;
  conditionId: string;
  tokenId: string;
  question: string;
  slug: string;
  market?: SignalMarket;
  outcome: string;
  side: "BUY" | "SELL";
  price: number;
  notionalUsd: number;
  liquidityUsd?: number;
  sharpScore: number;
  flags?: string[];
  walletCount?: number;
  ageSeconds?: number;
  rank?: number;
}

export interface SignalsResponse {
  ok: boolean;
  service: string;
  count: number;
  signals: SharpSignal[];
  generatedAt?: string;
  stats?: Record<string, unknown>;
}

export interface WhaleEntry {
  rank: number;
  address: string;
  shortAddress: string;
  name: string;
  pnlUsd: number;
  volumeUsd: number;
  mirrorUrl: string;
  tmaMirrorUrl?: string;
}

export interface WhalesResponse {
  ok: boolean;
  version?: string;
  timePeriod: string;
  sortBy: string;
  count: number;
  whales: WhaleEntry[];
  updatedAt?: string;
}

export interface OrderbookLevel {
  price: number;
  size: number;
}

export interface TradeContextResponse {
  ok: boolean;
  assetId: string;
  marketVersion: string;
  negRisk: boolean;
  tickSize: string;
  minOrderSize: string;
  bestBid: number | null;
  bestAsk: number | null;
  midpoint: number | null;
  spread: number | null;
  bidDepthUsd: number;
  askDepthUsd: number;
  bids: OrderbookLevel[];
  asks: OrderbookLevel[];
  domain: ClobV2Domain;
  market?: SignalMarket;
  builder?: Partial<BuilderConfigResponse>;
}

export interface WalletPosition {
  title: string;
  question?: string;
  slug: string;
  tokenId: string;
  outcome: string;
  size: number;
  avgPrice: number;
  curPrice: number;
  currentValueUsd: number;
  entryCostUsd?: number;
  cashPnl?: number;
  percentPnl?: number;
}

export interface WalletMirrorResponse {
  ok: boolean;
  address: string;
  shortAddress?: string;
  name?: string;
  count: number;
  positions: WalletPosition[];
  summary?: {
    openPositions: number;
    totalValueUsd: number;
    totalCostUsd: number;
    totalUnrealizedPnlUsd: number;
  };
}

export interface QuarterKellyParams {
  bankrollUsd: number;
  marketPrice: number;
  winProb?: number | null;
  edgeBps?: number;
  kellyFraction?: number;
  maxUsdPerTrade?: number | null;
}

export interface QuarterKellyResult {
  fullKellyFraction: number;
  appliedFraction: number;
  assumedWinProb: number;
  expectedEdgeBps: number;
  stakeUsd: number;
  shares: number;
}

export interface ClobV2Amounts {
  side: "BUY" | "SELL";
  sideInt: 0 | 1;
  price: number;
  shares: number;
  notionalUsd: number;
  makerAmount: string;
  takerAmount: string;
  tickSize: string;
}

export interface BuilderFeeBreakdown {
  orderType: string;
  feeRole: "maker" | "taker";
  feeBps: number;
  feePct: string;
  takerFeeBps: number;
  makerFeeBps: number;
  estimatedFeeUsd: number;
}

export interface UnsignedOrderParams {
  tokenId?: string;
  side?: "BUY" | "SELL";
  price?: number | null;
  usd?: number | null;
  shares?: number | null;
  maker?: string;
  signer?: string | null;
  orderType?: "GTC" | "GTD" | "FOK" | "FAK";
  signatureType?: 0 | 1 | 2;
  builderCode?: string | null;
  takerFeeBps?: number | null;
  makerFeeBps?: number | null;
  tickSize?: string | number | null;
  minOrderSize?: string | number | null;
  domain?: Partial<ClobV2Domain> | null;
  salt?: string | number | bigint | null;
  timestampMs?: number | null;
  metadata?: string;
  builderConfig?: BuilderConfigResponse | null;
  tradeContext?: TradeContextResponse | null;
}

export interface UnsignedClobV2Order {
  protocol: "clob-v2";
  nonCustodial: true;
  orderType: "GTC" | "GTD" | "FOK" | "FAK";
  summary: {
    tokenId: string;
    side: "BUY" | "SELL";
    price: number;
    shares: number;
    notionalUsd: number;
    tickSize: string;
    minOrderSize: number;
    maker: string;
    signer: string;
  };
  fee: BuilderFeeBreakdown;
  builder: {
    builderCode: string;
    takerFeeBps: number;
    makerFeeBps: number;
    chainId: number;
    verifyingContract: string;
  };
  typedData: {
    types: typeof EIP712_CLOB_V2_TYPES;
    domain: ClobV2Domain;
    primaryType: "Order";
    message: {
      salt: string;
      maker: string;
      signer: string;
      tokenId: string;
      makerAmount: string;
      takerAmount: string;
      side: 0 | 1;
      signatureType: 0 | 1 | 2;
      timestamp: string;
      metadata: string;
      builder: string;
    };
  };
  disclosure: string;
}

export class ClobV2ClientError extends Error {
  status: number | null;
  url: string | null;
  payload: unknown;
  constructor(
    message: string,
    meta?: { status?: number | null; url?: string | null; payload?: unknown }
  );
}

export function fetchBuilderConfig(options?: RequestOptions): Promise<BuilderConfigResponse>;
export function fetchLiveSignals(
  params?: { minUsd?: number; limit?: number; query?: string; baseUrl?: string },
  options?: RequestOptions
): Promise<SignalsResponse>;
export function fetchTopWhales(
  params?: { timePeriod?: "day" | "week" | "month" | "all"; sortBy?: "PNL" | "VOLUME"; limit?: number; baseUrl?: string },
  options?: RequestOptions
): Promise<WhalesResponse>;
export function fetchTradeContext(
  params: { slug?: string; tokenId?: string; conditionId?: string; side?: "BUY" | "SELL"; sizeUsd?: number; baseUrl?: string },
  options?: RequestOptions
): Promise<TradeContextResponse>;
export function fetchWalletMirror(
  params: string | { wallet?: string; address?: string; limit?: number; sortBy?: string; baseUrl?: string },
  options?: RequestOptions
): Promise<WalletMirrorResponse>;
export function computeQuarterKellyStake(params?: QuarterKellyParams): QuarterKellyResult;
export function computeClobV2Amounts(params: {
  side?: "BUY" | "SELL";
  price: number;
  usd?: number | null;
  shares?: number | null;
  tickSize?: string | number;
}): ClobV2Amounts;
export function calculateBuilderFee(params: {
  notionalUsd: number;
  orderType?: "GTC" | "GTD" | "FOK" | "FAK";
  takerFeeBps?: number;
  makerFeeBps?: number;
}): BuilderFeeBreakdown;
export function buildUnsignedClobV2Order(params: UnsignedOrderParams): UnsignedClobV2Order;

export interface ClobV2ClientConfig extends RequestOptions {
  builderCode?: string;
  takerFeeBps?: number;
  makerFeeBps?: number;
}

export function createClobV2Client(config?: ClobV2ClientConfig): {
  baseUrl: string;
  builderCode: string;
  takerFeeBps: number;
  makerFeeBps: number;
  getBuilderConfig: () => Promise<BuilderConfigResponse>;
  getSignals: (params?: { minUsd?: number; limit?: number; query?: string }) => Promise<SignalsResponse>;
  getTopWhales: (params?: { timePeriod?: "day" | "week" | "month" | "all"; sortBy?: "PNL" | "VOLUME"; limit?: number }) => Promise<WhalesResponse>;
  getTradeContext: (params: { slug?: string; tokenId?: string; conditionId?: string; side?: "BUY" | "SELL"; sizeUsd?: number }) => Promise<TradeContextResponse>;
  getWalletMirror: (params: string | { wallet?: string; address?: string; limit?: number; sortBy?: string }) => Promise<WalletMirrorResponse>;
  computeQuarterKellyStake: typeof computeQuarterKellyStake;
  computeClobV2Amounts: typeof computeClobV2Amounts;
  calculateBuilderFee: typeof calculateBuilderFee;
  buildUnsignedOrder: typeof buildUnsignedClobV2Order;
};
