# SolScout Agent

**Grounded Autonomous Solana Due-Diligence, New-Pool Policy Scout & Trade-Price Guard Agent (Web Agent Console + Stdio MCP Server + CLI)** powered by CoinGecko Onchain API and Solana Mainnet JSON-RPC.

- **Live Web Agent:** https://metopq.github.io/solscout-agent/
- **Demo Video (<= 3 min):** https://youtu.be/hIBcx6zcZxI

![SolScout Autonomous Due Diligence](screenshots/agent_diligence.png)
![SolScout Autonomous New Pool Scout](screenshots/agent_scout.png)

## Why Grounded Autonomy Matters
Every number in SolScout's output memo cites the exact CoinGecko API URL and Solana JSON-RPC slot from which it was retrieved:
1. **Autonomous Due-Diligence Mission:** Fetches CoinGecko token info + pool liquidity, checks Solana `mintAuthority` / `freezeAuthority`, runs a live Jupiter Swap v1 quote vs CoinGecko spot price guard (`ALLOW_EXECUTION` vs `BLOCK_TRADE`), and synthesizes a sourced audit memo.
2. **Autonomous New-Pool Policy Scout:** Continuously scans `/networks/solana/new_pools` and enforces liquidity (`>= $20K` reserve) and Vol/TVL churn (`<= 12x`) guardrails.
3. **Stdio MCP Server (`agent/mcp-server.mjs`):** Exposes `solscout_token_diligence` and `solscout_scan_new_pools` over Model Context Protocol (`stdio`).

## How CoinGecko API is Used
- `/api/v2/networks/solana/tokens/{mint}/info` & `/pools` — reference price, liquidity depth, 24h volume, and top-10 holder % for grounded diligence & trade-guard deviation checks.
- `/api/v2/networks/solana/new_pools` — autonomous pool screening against wash-churn & shallow liquidity guardrails.

## How Solana is Used
- Calls Solana Mainnet-Beta JSON-RPC (`getAccountInfo` with `jsonParsed` and `getBalance`) to verify token authorities on-chain with exact slot provenance and wallet SOL balances.
- Integrates live Jupiter Swap v1 quote routing checks and Phantom/Solflare wallet connection.

## Setup & Local Run
```bash
git clone https://github.com/metopq/solscout-agent.git
cd solscout-agent
cp .env.example .env
npm install
npm test
npm run agent:scout
npm run build
npm run dev
```

Data powered by [CoinGecko API](https://www.coingecko.com/en/api).
