import http from 'node:http';

const PORT = Number(process.env.PORT || 8789);
const CG_KEY = process.env.COINGECKO_API_KEY || '';

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = req.url || '/';
  if (!url.startsWith('/gt/')) { res.writeHead(404); return res.end('Use /gt/...'); }
  const upstream = await fetch(`https://api.geckoterminal.com/api/v2${url.slice(3)}`, {
    headers: CG_KEY ? { 'x-cg-demo-api-key': CG_KEY } : {}
  });
  const body = await upstream.text();
  res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
  return res.end(body);
});

server.listen(PORT, () => console.log(`SolScout proxy listening on ${PORT}`));
