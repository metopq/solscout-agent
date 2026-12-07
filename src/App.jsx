import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Play,
  Radar,
  RefreshCw,
  Settings,
  ShieldCheck,
  Terminal,
  Wallet
} from 'lucide-react';
import {
  evaluatePoolCandidatePolicy,
  evaluateTradePriceGuard,
  synthesizeGroundedMemo
} from './lib/agentEngine.js';
import {
  AGENT_TARGETS,
  agentFetchTokenEvidence,
  agentFetchTradeQuote,
  agentScanNewPools,
  getApiConfig,
  saveApiConfig
} from './lib/coingecko.js';
import {
  connectAgentWallet,
  fetchWalletPolicyBalance,
  verifyMintOnSolana
} from './lib/solana.js';

export default function App() {
  const [tab, setTab] = useState('diligence');
  const [mint, setMint] = useState(AGENT_TARGETS[0].mint);
  const [tradeUsd, setTradeUsd] = useState(250);
  const [maxDevPct, setMaxDevPct] = useState(2.0);
  const [minReserveUsd, setMinReserveUsd] = useState(20000);

  const [running, setRunning] = useState(false);
  const [stepsLog, setStepsLog] = useState([]);
  const [memoResult, setMemoResult] = useState(null);
  const [scoutResults, setScoutResults] = useState([]);
  const [walletStatus, setWalletStatus] = useState(null);
  const [error, setError] = useState('');

  const [copied, setCopied] = useState(false);
  const [showApiModal, setShowApiModal] = useState(false);
  const [apiCfg, setApiCfg] = useState(() => getApiConfig());

  function pushStep(step, detail) {
    setStepsLog((prev) => [...prev, { ts: new Date().toLocaleTimeString(), step, detail }]);
  }

  async function runTokenDiligenceMission(targetMint = mint) {
    setRunning(true);
    setError('');
    setStepsLog([]);
    try {
      pushStep('TOOL: CoinGecko Onchain API', `Fetching token metadata & pools for ${targetMint.slice(0, 8)}...`);
      const cg = await agentFetchTokenEvidence(targetMint);
      pushStep('EVIDENCE LOCKED', `${cg.tokenInfo.symbol} spot $${cg.tokenInfo.priceUsd.toFixed(6)} across ${cg.pools.length} DEX pools.`);

      pushStep('TOOL: Solana Mainnet JSON-RPC', 'Calling getAccountInfo(jsonParsed) for mint & freeze authorities...');
      const rpcInfo = await verifyMintOnSolana(targetMint);
      pushStep('ON-CHAIN VERIFIED', `Slot #${rpcInfo.slot.toLocaleString()} | Freeze=${rpcInfo.freezeAuthority ? 'ACTIVE' : 'None'} | Mint=${rpcInfo.mintAuthority ? 'ACTIVE' : 'None'}`);

      pushStep('TOOL: Trade-Price Guardrail', `Comparing $${tradeUsd} Jupiter Swap v1 quote vs CoinGecko spot (max ±${maxDevPct}%)...`);
      let guard = { action: 'NOT_RUN', reason: 'Quote unavailable' };
      try {
        const q = await agentFetchTradeQuote({ mint: targetMint, decimals: rpcInfo.decimals, usdSize: tradeUsd });
        guard = evaluateTradePriceGuard({
          usdSize: tradeUsd,
          coingeckoSpotUsd: cg.tokenInfo.priceUsd,
          quotedOutTokens: q.quotedOutTokens,
          maxDeviationPct: maxDevPct
        });
        pushStep(`POLICY RESULT: ${guard.action}`, guard.reason);
      } catch (qErr) {
        pushStep('POLICY NOTE', qErr.message);
      }

      const synthesized = synthesizeGroundedMemo({
        tokenInfo: cg.tokenInfo,
        pools: cg.pools,
        rpcInfo,
        tradeGuard: guard,
        sources: [...cg.sources, `${rpcInfo.rpcUrl} (getAccountInfo @ slot ${rpcInfo.slot})`]
      });
      setMemoResult({ ...synthesized, guard, cg, rpcInfo });
      pushStep('MISSION COMPLETE', `Posture: ${synthesized.posture}`);
    } catch (err) {
      setError(err?.message || 'Agent run failed.');
    } finally {
      setRunning(false);
    }
  }

  async function runNewPoolScoutMission() {
    setRunning(true);
    setError('');
    try {
      const { url, items } = await agentScanNewPools();
      const evaluated = items.map((p) => ({
        ...p,
        ...evaluatePoolCandidatePolicy(p, minReserveUsd, 12),
        source: url
      }));
      setScoutResults(evaluated);
    } catch (err) {
      setError(err?.message || 'New-pool scout failed.');
    } finally {
      setRunning(false);
    }
  }

  async function handleConnectWallet() {
    try {
      const pubkey = await connectAgentWallet();
      const bal = await fetchWalletPolicyBalance(pubkey);
      setWalletStatus(bal);
    } catch (err) {
      setError(err?.message || 'Wallet connection note.');
    }
  }

  useEffect(() => {
    runTokenDiligenceMission(AGENT_TARGETS[0].mint);
    fetchWalletPolicyBalance('vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg')
      .then(setWalletStatus)
      .catch(() => {});
  }, []);

  function copyMemo() {
    if (!memoResult?.memo) return;
    navigator.clipboard.writeText(memoResult.memo);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="shell">
      <header className="header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: 'linear-gradient(135deg, #0ea5e9, #10b981)', display: 'grid', placeItems: 'center', color: '#031117' }}>
            <Bot size={22} />
          </div>
          <div>
            <div className="font-display" style={{ fontSize: 18, fontWeight: 700 }}>
              SolScout Agent
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Grounded Autonomous Solana Due-Diligence, New-Pool Scout &amp; Trade-Price Guard (+ Stdio MCP Server)
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {walletStatus && (
            <span className="badge badge-ok font-mono">
              Wallet Guard: {walletStatus.solBalance.toFixed(2)} SOL (Slot #{walletStatus.slot.toLocaleString()})
            </span>
          )}
          <button className="btn" onClick={() => setShowApiModal(true)}>
            <Settings size={14} /> API ({apiCfg.mode})
          </button>
          <button className="btn btn-primary" onClick={handleConnectWallet}>
            <Wallet size={14} /> Connect Wallet
          </button>
        </div>
      </header>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button className={`btn-tab ${tab === 'diligence' ? 'active' : ''}`} onClick={() => setTab('diligence')}>
          <ShieldCheck size={15} /> Autonomous Due-Diligence &amp; Trade Guard
        </button>
        <button
          className={`btn-tab ${tab === 'scout' ? 'active' : ''}`}
          onClick={() => {
            setTab('scout');
            if (scoutResults.length === 0) runNewPoolScoutMission();
          }}
        >
          <Radar size={15} /> Autonomous New-Pool Scout
        </button>
        <button className={`btn-tab ${tab === 'mcp' ? 'active' : ''}`} onClick={() => setTab('mcp')}>
          <Terminal size={15} /> Stdio MCP Server &amp; CLI Runner
        </button>
      </div>

      {error && (
        <div className="card" style={{ borderColor: 'rgba(244,63,94,.5)', marginBottom: 14, color: '#fda4af' }}>
          <strong>Agent Alert:</strong> {error}
        </div>
      )}

      {tab === 'diligence' && (
        <div className="grid-2">
          <div style={{ display: 'grid', gap: 14 }}>
            <div className="card">
              <h2 className="font-display" style={{ margin: '0 0 10px', fontSize: 16 }}>
                1. Configure Agent Mission &amp; Guardrails
              </h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                {AGENT_TARGETS.map((t) => (
                  <button
                    key={t.mint}
                    className="btn"
                    style={{ padding: '5px 10px', fontSize: 12, borderColor: mint === t.mint ? '#38bdf8' : undefined }}
                    onClick={() => {
                      setMint(t.mint);
                      runTokenDiligenceMission(t.mint);
                    }}
                  >
                    {t.symbol}
                  </button>
                ))}
              </div>
              <input
                className="input font-mono"
                value={mint}
                onChange={(e) => setMint(e.target.value)}
                placeholder="Solana SPL Token Mint"
                style={{ marginBottom: 10 }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>Order Size ($ USDC)</label>
                  <input className="input font-mono" type="number" value={tradeUsd} onChange={(e) => setTradeUsd(Number(e.target.value) || 100)} />
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: 'var(--muted)' }}>Max Spot Deviation (%)</label>
                  <input className="input font-mono" type="number" step="0.5" value={maxDevPct} onChange={(e) => setMaxDevPct(Number(e.target.value) || 2)} />
                </div>
              </div>
              <button className="btn btn-primary" onClick={() => runTokenDiligenceMission(mint)} disabled={running}>
                <Play size={14} /> {running ? 'Agent Running...' : 'Run Grounded Agent Audit'}
              </button>
            </div>

            <div className="card">
              <h3 className="font-display" style={{ margin: '0 0 10px', fontSize: 15 }}>
                2. Verifiable Tool Execution Trace
              </h3>
              <div style={{ display: 'grid', gap: 8 }}>
                {stepsLog.map((s, idx) => (
                  <div key={idx} style={{ padding: '8px 10px', borderRadius: 8, background: '#080c13', border: '1px solid var(--border)', fontSize: 12 }}>
                    <div className="font-mono" style={{ color: '#7dd3fc', fontWeight: 700 }}>
                      [{s.ts}] {s.step}
                    </div>
                    <div style={{ color: 'var(--muted)' }}>{s.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 className="font-display" style={{ margin: 0, fontSize: 16 }}>
                  3. Grounded Agent Output Memo
                </h2>
                {memoResult && (
                  <span
                    className={`badge ${memoResult.posture.startsWith('PASS') ? 'badge-ok' : memoResult.posture.startsWith('CAUTION') ? 'badge-warn' : 'badge-bad'}`}
                    style={{ marginTop: 6 }}
                  >
                    {memoResult.posture}
                  </span>
                )}
              </div>
              <button className="btn" onClick={copyMemo}>
                {copied ? <Check size={14} /> : <Copy size={14} />} Copy Memo
              </button>
            </div>
            <div className="memo-box">{memoResult ? memoResult.memo : 'Waiting for agent run...'}</div>
          </div>
        </div>
      )}

      {tab === 'scout' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: 16 }}>
                Autonomous New-Pool Policy Filter (&gt;= ${minReserveUsd.toLocaleString()} Reserve &amp; &lt;= 12x Churn)
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
                Screens CoinGecko Onchain new_pools and blocks thin-book / high-churn launches automatically.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input font-mono"
                type="number"
                style={{ width: 120 }}
                value={minReserveUsd}
                onChange={(e) => setMinReserveUsd(Number(e.target.value) || 20000)}
              />
              <button className="btn btn-primary" onClick={runNewPoolScoutMission} disabled={running}>
                <RefreshCw size={14} /> Scan New Pools
              </button>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Pool</th>
                  <th>DEX</th>
                  <th>Reserve Depth</th>
                  <th>24h Vol</th>
                  <th>Churn</th>
                  <th>Agent Decision</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {scoutResults.map((p) => (
                  <tr key={p.address}>
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td style={{ color: 'var(--muted)' }}>{p.dexName}</td>
                    <td className="font-mono">${p.reserveUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                    <td className="font-mono">${p.volume24h.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                    <td className="font-mono">{p.churnRatio.toFixed(1)}x</td>
                    <td>
                      <span className={`badge ${p.passed ? 'badge-ok' : 'badge-bad'}`}>
                        {p.verdict}
                      </span>
                    </td>
                    <td style={{ fontSize: 11.5, color: 'var(--muted)' }}>{p.reasons.join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'mcp' && (
        <div className="card">
          <h2 className="font-display" style={{ margin: '0 0 8px', fontSize: 16 }}>
            Model Context Protocol (`stdio` MCP Server) &amp; CLI Runner
          </h2>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--muted)' }}>
            SolScout Agent ships with a standalone JSON-RPC MCP server (<code>agent/mcp-server.mjs</code>) and CLI runner (<code>agent/cli.mjs</code>) so any AI assistant (Claude Desktop, Cursor, Antigravity) can invoke grounded Solana diligence and pool scouting tools locally.
          </p>
          <div className="memo-box">{`{
  "mcpServers": {
    "solscout-agent": {
      "command": "node",
      "args": ["agent/mcp-server.mjs"]
    }
  }
}

# Available Tools:
# 1. solscout_token_diligence({ mint, usdSize })
# 2. solscout_scan_new_pools()

# Or run standalone autonomous CLI scan:
# npm run agent:scout`}</div>
        </div>
      )}

      <footer style={{ marginTop: 22, paddingTop: 14, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 12.5, color: 'var(--muted)' }}>
        <div>
          All agent facts &amp; price quotes grounded via{' '}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" style={{ color: '#6ee7b7', fontWeight: 700, textDecoration: 'none' }}>
            CoinGecko API
          </a>{' '}
          + Solana Mainnet JSON-RPC + Jupiter Swap v1.
        </div>
        <div>MCP Server: <code>agent/mcp-server.mjs</code></div>
      </footer>

      {showApiModal && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3 className="font-display" style={{ margin: '0 0 6px' }}>CoinGecko Data Source</h3>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)' }}>Zero keys bundled. Use keyless public endpoints or your off-device proxy.</p>
            <label style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 13 }}>
              <input type="radio" checked={apiCfg.mode === 'keyless'} onChange={() => setApiCfg({ ...apiCfg, mode: 'keyless' })} />
              Keyless Public API
            </label>
            <label style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 13 }}>
              <input type="radio" checked={apiCfg.mode === 'proxy'} onChange={() => setApiCfg({ ...apiCfg, mode: 'proxy' })} />
              Custom Off-Device Proxy
            </label>
            {apiCfg.mode === 'proxy' && (
              <input className="input font-mono" value={apiCfg.proxyUrl} onChange={(e) => setApiCfg({ ...apiCfg, proxyUrl: e.target.value })} placeholder="https://your-proxy.example" />
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button className="btn" onClick={() => setShowApiModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={() => { saveApiConfig(apiCfg); setShowApiModal(false); runTokenDiligenceMission(mint); }}>Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
