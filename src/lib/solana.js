const RPC_URL = import.meta.env.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';

async function rpc(method, params = []) {
  const res = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  });
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || 'Solana RPC error');
  return j.result;
}

export async function verifyMintOnSolana(mint) {
  const infoRes = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);
  const info = infoRes?.value?.data?.parsed?.info || {};
  return {
    address: mint,
    slot: infoRes?.context?.slot || 0,
    decimals: info?.decimals ?? 6,
    freezeAuthority: info?.freezeAuthority || null,
    mintAuthority: info?.mintAuthority || null,
    rpcUrl: RPC_URL
  };
}

export async function fetchWalletPolicyBalance(wallet) {
  const bal = await rpc('getBalance', [wallet]);
  return {
    address: wallet,
    slot: bal?.context?.slot || 0,
    solBalance: (Number(bal?.value) || 0) / 1e9
  };
}

export async function connectAgentWallet() {
  const provider = window?.phantom?.solana || window?.solflare || window?.solana;
  if (!provider) {
    throw new Error('No browser wallet installed — enter any Solana wallet address for dry-run policy checks.');
  }
  const resp = await provider.connect();
  const key = resp?.publicKey?.toString?.() || provider?.publicKey?.toString?.();
  if (!key) throw new Error('Connection cancelled.');
  return key;
}
