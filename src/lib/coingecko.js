// Grounded CoinGecko Onchain + Jupiter client for SolScout Agent (Zero bundled keys)

const DEFAULT_GT = 'https://api.geckoterminal.com/api/v2';
const ENV_PROXY = import.meta.env.VITE_COINGECKO_PROXY_URL || '';

export const AGENT_TARGETS = [
  { symbol: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', decimals: 6 },
  { symbol: 'RAY', mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', decimals: 6 },
  { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', decimals: 5 },
  { symbol: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', decimals: 6 }
];

export function getApiConfig() {
  try {
    const raw = localStorage.getItem('solscout_api_config');
    if (raw) {
      const p = JSON.parse(raw);
      return { mode: p.mode || 'keyless', proxyUrl: p.proxyUrl || ENV_PROXY || '' };
    }
  } catch {}
  return { mode: ENV_PROXY ? 'proxy' : 'keyless', proxyUrl: ENV_PROXY || '' };
}

export function saveApiConfig(cfg) {
  try { localStorage.setItem('solscout_api_config', JSON.stringify(cfg)); } catch {}
}

function gtUrl(path) {
  const cfg = getApiConfig();
  if (cfg.mode === 'proxy' && cfg.proxyUrl) {
    return `${cfg.proxyUrl.replace(/\/$/, '')}/gt${path}`;
  }
  return `${DEFAULT_GT}${path}`;
}

const memCache = new Map();

async function fetchRetry(url, retries = 3) {
  const hit = memCache.get(url);
  if (hit && Date.now() - hit.ts < 60_000) return hit.data;
  let attempt = 0;
  while (true) {
    const res = await fetch(url);
    if (res.status === 429 && attempt < retries) {
      attempt += 1;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
      continue;
    }
    if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
    const data = await res.json();
    memCache.set(url, { ts: Date.now(), data });
    return data;
  }
}

export async function agentFetchTokenEvidence(mint) {
  const infoUrl = gtUrl(`/networks/solana/tokens/${mint}/info`);
  const poolsUrl = gtUrl(`/networks/solana/tokens/${mint}/pools?include=dex&page=1`);
  const [infoRaw, poolsRaw] = await Promise.all([fetchRetry(infoUrl), fetchRetry(poolsUrl)]);

  const attr = infoRaw?.data?.attributes || {};
  const pools = (poolsRaw?.data || []).map((p) => ({
    address: p?.attributes?.address || '',
    name: p?.attributes?.name || '',
    dexName: p?.relationships?.dex?.data?.id || 'solana-dex',
    priceUsd: Number(p?.attributes?.base_token_price_usd) || 0,
    reserveUsd: Number(p?.attributes?.reserve_in_usd) || 0,
    volume24h: Number(p?.attributes?.volume_usd?.h24) || 0
  }));

  return {
    tokenInfo: {
      address: mint,
      symbol: attr.symbol || 'TOKEN',
      name: attr.name || 'Solana Token',
      priceUsd: pools[0]?.priceUsd || 0,
      top10HolderPct: attr.holders?.top_10_percentage != null ? Number(attr.holders.top_10_percentage) : null
    },
    pools,
    sources: [infoUrl, poolsUrl]
  };
}

export async function agentScanNewPools() {
  const url = gtUrl('/networks/solana/new_pools?include=dex&page=1');
  const raw = await fetchRetry(url);
  const items = (raw?.data || []).slice(0, 14).map((p) => ({
    address: p?.attributes?.address || '',
    name: p?.attributes?.name || 'Pool',
    dexName: p?.relationships?.dex?.data?.id || 'dex',
    priceUsd: Number(p?.attributes?.base_token_price_usd) || 0,
    reserveUsd: Number(p?.attributes?.reserve_in_usd) || 0,
    volume24h: Number(p?.attributes?.volume_usd?.h24) || 0,
    createdAt: p?.attributes?.pool_created_at || null
  }));
  return { url, items };
}

export async function agentFetchTradeQuote({ mint, decimals, usdSize }) {
  const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const url = `https://lite-api.jup.ag/swap/v1/quote?inputMint=${usdc}&outputMint=${mint}&amount=${Math.round(usdSize * 1e6)}&slippageBps=100`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Jupiter HTTP ${res.status}`);
  const q = await res.json();
  return {
    url,
    quotedOutTokens: (Number(q?.outAmount) || 0) / Math.pow(10, decimals ?? 6)
  };
}
