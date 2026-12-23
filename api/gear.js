// Gear list for the planner. Without GEAR_URL and GEAR_KEY, or on any failure, the page keeps its built-in catalog.
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  const { GEAR_URL, GEAR_KEY } = process.env;
  res.setHeader('cache-control', 'no-store');
  if (!GEAR_URL || !GEAR_KEY) return res.status(200).json({ source: 'built-in', items: [] });
  try {
    const r = await fetch(`${GEAR_URL}/rest/v1/rpc/downbeat_planner_catalog`, {
      method: 'POST',
      headers: { apikey: GEAR_KEY, 'content-type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(2500),
    });
    const items = r.ok ? await r.json() : null;
    if (!Array.isArray(items)) return res.status(200).json({ source: 'built-in', items: [] });
    res.setHeader('cache-control', 's-maxage=300, stale-while-revalidate=3600');
    return res.status(200).json({ source: 'gear-list', items });
  } catch {
    return res.status(200).json({ source: 'built-in', items: [] });
  }
}
