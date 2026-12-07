// CLI Autonomous Runner for SolScout Agent (node agent/cli.mjs scout | diligence <mint>)
import { evaluatePoolCandidatePolicy } from '../src/lib/agentEngine.js';

const cmd = process.argv[2] || 'scout';
const GT_BASE = 'https://api.geckoterminal.com/api/v2';

async function fetchJson(url) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
      continue;
    }
    return res.json();
  }
  return { data: [] };
}

async function main() {
  if (cmd === 'scout') {
    const res = await fetchJson(`${GT_BASE}/networks/solana/new_pools?page=1`);
    const pools = (res?.data || []).slice(0, 10).map((p) => {
      const row = {
        name: p?.attributes?.name,
        address: p?.attributes?.address,
        reserveUsd: Number(p?.attributes?.reserve_in_usd) || 0,
        volume24h: Number(p?.attributes?.volume_usd?.h24) || 0
      };
      return { ...row, ...evaluatePoolCandidatePolicy(row) };
    });
    console.log(JSON.stringify({ timestamp: new Date().toISOString(), source: `${GT_BASE}/networks/solana/new_pools`, results: pools }, null, 2));
  } else {
    console.log('Usage: node agent/cli.mjs scout');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
