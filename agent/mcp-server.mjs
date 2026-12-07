// Standalone Stdio MCP Server exposing grounded SolScout Agent tools (Zero API keys bundled)
import readline from 'node:readline';
import {
  evaluatePoolCandidatePolicy,
  evaluateTradePriceGuard,
  synthesizeGroundedMemo
} from '../src/lib/agentEngine.js';

const GT_BASE = 'https://api.geckoterminal.com/api/v2';
const RPC_URL = process.env.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';

async function runDiligence(mint, usdSize = 100) {
  const [infoRaw, poolsRaw, rpcRaw] = await Promise.all([
    fetch(`${GT_BASE}/networks/solana/tokens/${mint}/info`).then((r) => r.json()),
    fetch(`${GT_BASE}/networks/solana/tokens/${mint}/pools?include=dex&page=1`).then((r) => r.json()),
    fetch(RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [mint, { encoding: 'jsonParsed' }] })
    }).then((r) => r.json())
  ]);

  const attr = infoRaw?.data?.attributes || {};
  const pools = (poolsRaw?.data || []).map((p) => ({
    name: p?.attributes?.name,
    dexName: p?.relationships?.dex?.data?.id || 'solana-dex',
    reserveUsd: Number(p?.attributes?.reserve_in_usd) || 0,
    volume24h: Number(p?.attributes?.volume_usd?.h24) || 0
  }));
  const spotUsd = Number(poolsRaw?.data?.[0]?.attributes?.base_token_price_usd) || 0;
  const rpcInfo = {
    slot: rpcRaw?.result?.context?.slot || 0,
    decimals: rpcRaw?.result?.value?.data?.parsed?.info?.decimals ?? 6,
    freezeAuthority: rpcRaw?.result?.value?.data?.parsed?.info?.freezeAuthority || null,
    mintAuthority: rpcRaw?.result?.value?.data?.parsed?.info?.mintAuthority || null
  };

  let tradeGuard = { action: 'NOT_RUN', reason: 'Quote skipped' };
  try {
    const usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
    const q = await fetch(`https://lite-api.jup.ag/swap/v1/quote?inputMint=${usdc}&outputMint=${mint}&amount=${Math.round(usdSize * 1e6)}&slippageBps=100`).then((r) => r.json());
    const outTokens = (Number(q?.outAmount) || 0) / Math.pow(10, rpcInfo.decimals);
    tradeGuard = evaluateTradePriceGuard({ usdSize, coingeckoSpotUsd: spotUsd, quotedOutTokens: outTokens });
  } catch {
    // ignore quote outage
  }

  return synthesizeGroundedMemo({
    tokenInfo: {
      address: mint,
      name: attr.name,
      symbol: attr.symbol,
      priceUsd: spotUsd,
      top10HolderPct: attr.holders?.top_10_percentage != null ? Number(attr.holders.top_10_percentage) : null
    },
    pools,
    rpcInfo,
    tradeGuard,
    sources: [
      `${GT_BASE}/networks/solana/tokens/${mint}/info`,
      `${GT_BASE}/networks/solana/tokens/${mint}/pools`,
      `${RPC_URL} (getAccountInfo)`
    ]
  });
}

async function runPoolScout() {
  const raw = await fetch(`${GT_BASE}/networks/solana/new_pools?include=dex&page=1`).then((r) => r.json());
  const rows = (raw?.data || []).slice(0, 12).map((p) => {
    const item = {
      name: p?.attributes?.name,
      address: p?.attributes?.address,
      reserveUsd: Number(p?.attributes?.reserve_in_usd) || 0,
      volume24h: Number(p?.attributes?.volume_usd?.h24) || 0
    };
    return { ...item, ...evaluatePoolCandidatePolicy(item) };
  });
  return { scanned: rows.length, approved: rows.filter((r) => r.passed), rejected: rows.filter((r) => !r.passed) };
}

const TOOLS = [
  {
    name: 'solscout_token_diligence',
    description: 'Run grounded due diligence on a Solana token mint using CoinGecko Onchain API, Solana Mainnet RPC, and Jupiter quote guardrail.',
    inputSchema: { type: 'object', properties: { mint: { type: 'string' }, usdSize: { type: 'number' } }, required: ['mint'] }
  },
  {
    name: 'solscout_scan_new_pools',
    description: 'Autonomous new Solana pool scout scoring liquidity durability and filtering wash-churn traps via CoinGecko Onchain API.',
    inputSchema: { type: 'object', properties: {} }
  }
];

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }

  const reply = (result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: req.id, result })}\n`);
  const errReply = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: req.id, error: { code: -32000, message } })}\n`);

  try {
    if (req.method === 'initialize') {
      return reply({ protocolVersion: '2024-11-05', serverInfo: { name: 'solscout-agent-mcp', version: '1.0.0' }, capabilities: { tools: {} } });
    }
    if (req.method === 'tools/list') {
      return reply({ tools: TOOLS });
    }
    if (req.method === 'tools/call') {
      const name = req.params?.name;
      const args = req.params?.arguments || {};
      if (name === 'solscout_token_diligence') {
        const out = await runDiligence(args.mint, args.usdSize || 100);
        return reply({ content: [{ type: 'text', text: out.memo }] });
      }
      if (name === 'solscout_scan_new_pools') {
        const out = await runPoolScout();
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
      }
      return errReply(`Unknown tool: ${name}`);
    }
  } catch (err) {
    return errReply(err?.message || 'Internal error');
  }
});
