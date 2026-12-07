// Pure grounded AI agent reasoning & policy guardrails (zero hallucinated metrics)

export function evaluatePoolCandidatePolicy(pool, minReserveUsd = 20000, maxChurn = 12) {
  const reserve = Number(pool?.reserveUsd) || 0;
  const vol = Number(pool?.volume24h) || 0;
  const churn = reserve > 0 ? vol / reserve : 0;
  const reasons = [];

  if (reserve < minReserveUsd) {
    reasons.push(`Liquidity $${reserve.toFixed(0)} < policy floor $${minReserveUsd.toLocaleString()}`);
  }
  if (churn > maxChurn) {
    reasons.push(`Abnormal Vol/TVL churn ${churn.toFixed(1)}x > ${maxChurn}x`);
  }
  if (vol < 5000) {
    reasons.push(`Low 24h flow $${vol.toFixed(0)}`);
  }

  return {
    passed: reasons.length === 0,
    churnRatio: churn,
    verdict: reasons.length === 0 ? 'APPROVED_FOR_WATCHLIST' : 'REJECTED_BY_GUARDRAIL',
    reasons: reasons.length > 0 ? reasons : ['Meets depth, flow, and churn thresholds']
  };
}

export function evaluateTradePriceGuard({ usdSize, coingeckoSpotUsd, quotedOutTokens, maxDeviationPct = 2.0 }) {
  const size = Number(usdSize) || 0;
  const spot = Number(coingeckoSpotUsd) || 0;
  const out = Number(quotedOutTokens) || 0;

  if (size <= 0 || spot <= 0 || out <= 0) {
    return {
      action: 'BLOCK_TRADE',
      deviationPct: 100,
      impliedExecPrice: 0,
      reason: 'Missing valid CoinGecko reference price or DEX execution quote.'
    };
  }

  const impliedExecPrice = size / out;
  const deviationPct = ((impliedExecPrice - spot) / spot) * 100;
  const absDev = Math.abs(deviationPct);

  if (absDev > maxDeviationPct) {
    return {
      action: 'BLOCK_TRADE',
      deviationPct,
      impliedExecPrice,
      reason: `Execution price $${impliedExecPrice.toFixed(6)} deviates ${deviationPct.toFixed(2)}% from CoinGecko spot $${spot.toFixed(6)} (limit ${maxDeviationPct}%).`
    };
  }

  return {
    action: 'ALLOW_EXECUTION',
    deviationPct,
    impliedExecPrice,
    reason: `Within policy (${deviationPct >= 0 ? '+' : ''}${deviationPct.toFixed(2)}% vs CoinGecko spot $${spot.toFixed(6)}).`
  };
}

export function synthesizeGroundedMemo({
  tokenInfo,
  pools = [],
  rpcInfo,
  tradeGuard,
  sources = []
}) {
  const topPool = pools[0] || null;
  const top10 = tokenInfo?.top10HolderPct;
  const freezeRisk = Boolean(rpcInfo?.freezeAuthority) && tokenInfo?.address !== 'So11111111111111111111111111111111111111112';
  const mintRisk = Boolean(rpcInfo?.mintAuthority) && tokenInfo?.address !== 'So11111111111111111111111111111111111111112';

  let posture = 'PASS — LOW TECHNICAL RISK';
  if (freezeRisk || (topPool?.reserveUsd || 0) < 15000) {
    posture = 'HALT — CRITICAL RISK FLAG';
  } else if (mintRisk || (top10 != null && top10 >= 55) || tradeGuard?.action === 'BLOCK_TRADE') {
    posture = 'CAUTION — GUARDRAIL REVIEW';
  }

  const citations = sources.map((s, idx) => `[${idx + 1}] ${s}`).join('\n');

  const memo = `SOLSCOUT AGENT — GROUNDED DUE-DILIGENCE MEMO
==================================================
Asset: ${tokenInfo?.name || 'Token'} (${tokenInfo?.symbol || 'UNKNOWN'})
Mint: ${tokenInfo?.address || 'N/A'}
Agent Verdict: ${posture}

1. Market & Liquidity Evidence (CoinGecko Onchain API)
- Spot Price: $${(tokenInfo?.priceUsd || 0).toFixed(6)}
- Top DEX Pool: ${topPool ? `${topPool.name} on ${topPool.dexName}` : 'N/A'}
- Pool Reserve Depth: $${(topPool?.reserveUsd || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}
- 24h Pool Volume: $${(topPool?.volume24h || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}
- Top 10 Holder Concentration: ${top10 != null ? `${top10.toFixed(1)}%` : 'Not disclosed'}

2. On-Chain Authority Verification (Solana Mainnet Slot #${(rpcInfo?.slot || 0).toLocaleString()})
- Decimals: ${rpcInfo?.decimals ?? 'N/A'}
- Freeze Authority: ${freezeRisk ? `ACTIVE (${rpcInfo.freezeAuthority})` : 'RENOUNCED / NONE'}
- Mint Authority: ${mintRisk ? `ACTIVE (${rpcInfo.mintAuthority})` : 'RENOUNCED / NONE'}

3. Autonomous Trade-Price Guardrail (CoinGecko vs Jupiter Quote)
- Policy Decision: ${tradeGuard?.action || 'NOT_RUN'}
- Rationale: ${tradeGuard?.reason || 'N/A'}

Traceable Data Sources:
${citations || '[1] CoinGecko Onchain API + Solana Mainnet JSON-RPC'}`;

  return { posture, memo };
}
