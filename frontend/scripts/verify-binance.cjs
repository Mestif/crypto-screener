// Read-only probe: one combined stream, one REST check, one delayed retry only on mismatch.
const socket = new WebSocket('wss://fstream.binance.com/market/stream?streams=btcusdt@kline_1m/btcusdt@aggTrade');
const counts = { kline: 0, aggTrade: 0 };
const ages = { kline: [], aggTrade: [] };
let checking = false;
let finished = false;
const finish = (result, ok) => {
  if (finished) return;
  finished = true;
  clearTimeout(timeout);
  socket.close();
  console.log(JSON.stringify({ ...result, counts, eventAgeMs: Object.fromEntries(Object.entries(ages).map(([kind, samples]) => [kind, samples.length ? { min: Math.min(...samples), max: Math.max(...samples), mean: Math.round(samples.reduce((a,b) => a+b, 0) / samples.length) } : null])) }, null, 2));
  process.exitCode = ok ? 0 : 1;
};
const timeout = setTimeout(() => finish({ error: 'Closed kline verification timed out' }, false), 110000);
socket.onerror = () => finish({ error: 'WebSocket transport failed' }, false);
socket.onmessage = async ({ data }) => {
  const event = JSON.parse(data).data;
  if (!event || !(event.e in counts)) return;
  counts[event.e]++;
  if (ages[event.e].length < 2000) ages[event.e].push(Date.now() - event.E);
  if (event.e !== 'kline' || !event.k.x || checking) return;
  checking = true;
  socket.close();
  try {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const response = await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1m&startTime=${event.k.t}&endTime=${event.k.T}&limit=1`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) return finish({ error: `REST ${response.status}`, retryAfter: response.headers.get('retry-after') }, false);
    let [bar] = await response.json();
    const ws = [event.k.t, event.k.o, event.k.h, event.k.l, event.k.c, event.k.v].map(Number);
    let rest = bar?.slice(0, 6).map(Number);
    const firstRest = rest;
    if (rest && !ws.every((value, index) => value === rest[index])) {
      await new Promise(resolve => setTimeout(resolve, 30000));
      const retry = await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1m&startTime=${event.k.t}&endTime=${event.k.T}&limit=1`, { signal: AbortSignal.timeout(10000) });
      if (!retry.ok) return finish({ error: `REST recheck ${retry.status}` }, false);
      [bar] = await retry.json();
      rest = bar?.slice(0, 6).map(Number);
    }
    const matches = Boolean(rest && ws.every((value, index) => value === rest[index]));
    finish({ matches, closedTime: new Date(event.k.t).toISOString(), websocket: ws, firstRest, rest }, matches);
  } catch (error) { finish({ error: String(error) }, false); }
};
