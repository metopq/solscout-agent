import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePoolCandidatePolicy,
  evaluateTradePriceGuard,
  synthesizeGroundedMemo
} from '../src/lib/agentEngine.js';

test('evaluatePoolCandidatePolicy blocks thin/wash pools and approves healthy liquidity', () => {
  const thin = evaluatePoolCandidatePolicy({ reserveUsd: 4000, volume24h: 150000 });
  assert.equal(thin.passed, false);
  assert.equal(thin.verdict, 'REJECTED_BY_GUARDRAIL');

  const good = evaluatePoolCandidatePolicy({ reserveUsd: 125000, volume24h: 320000 });
  assert.equal(good.passed, true);
  assert.equal(good.verdict, 'APPROVED_FOR_WATCHLIST');
});

test('evaluateTradePriceGuard blocks execution when DEX quote diverges from CoinGecko spot', () => {
  const blocked = evaluateTradePriceGuard({
    usdSize: 100,
    coingeckoSpotUsd: 1.0,
    quotedOutTokens: 92,
    maxDeviationPct: 2.0
  });
  assert.equal(blocked.action, 'BLOCK_TRADE');

  const allowed = evaluateTradePriceGuard({
    usdSize: 100,
    coingeckoSpotUsd: 1.0,
    quotedOutTokens: 99.6,
    maxDeviationPct: 2.0
  });
  assert.equal(allowed.action, 'ALLOW_EXECUTION');
});

test('synthesizeGroundedMemo cites CoinGecko metrics and Solana RPC slot accurately', () => {
  const out = synthesizeGroundedMemo({
    tokenInfo: { name: 'Jupiter', symbol: 'JUP', address: 'JUP111', priceUsd: 0.215, top10HolderPct: 41.2 },
    pools: [{ name: 'JUP / SOL', dexName: 'Meteora', reserveUsd: 1400000, volume24h: 1600000 }],
    rpcInfo: { slot: 478575000, decimals: 6, freezeAuthority: null, mintAuthority: null },
    tradeGuard: { action: 'ALLOW_EXECUTION', reason: 'Spread +0.15% within 2.0% limit.' },
    sources: ['https://api.geckoterminal.com/api/v2/networks/solana/tokens/JUP111/info']
  });
  assert.equal(out.posture, 'PASS — LOW TECHNICAL RISK');
  assert.ok(out.memo.includes('Slot #478,575,000'));
  assert.ok(out.memo.includes('ALLOW_EXECUTION'));
});
