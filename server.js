/**
 * Dashboard Server
 * ─────────────────────────────────────────────────────────────────
 * Instalar dependências:  npm install
 * Iniciar:                node server.js
 * Acessar:                http://localhost:3000  (ou IP da máquina)
 */

'use strict';

const http      = require('http');
const fs        = require('fs');
const path      = require('path');
const { URL }   = require('url');
const cfg       = require('./config');

// ── WebSocket puro (sem dependência externa) ──────────────────────
const crypto = require('crypto');

// ─────────────────────────────────────────────────────────────────
//  Estado em memória
// ─────────────────────────────────────────────────────────────────
const state = {
  weather:  null,
  calendar: null,
  currency: null,
};

const clients = new Set();   // sockets WebSocket conectados

// ─────────────────────────────────────────────────────────────────
//  Utilitários HTTP fetch (Node nativo — Node 18+)
//  Fallback para versões anteriores usando http/https modules
// ─────────────────────────────────────────────────────────────────
function httpGet(urlStr, headers = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const mod    = parsed.protocol === 'https:' ? require('https') : require('http');
    const opts   = {
      hostname: parsed.hostname,
      port:     parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path:     parsed.pathname + parsed.search,
      headers:  { 'User-Agent': 'DashboardServer/1.0', ...headers },
      timeout:  10000,
    };
    const req = mod.get(opts, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
  });
}

// ─────────────────────────────────────────────────────────────────
//  CLIMA — Open-Meteo (gratuito, sem chave)
// ─────────────────────────────────────────────────────────────────
const WMO_ICON = {
  0:'☀️',1:'🌤',2:'⛅',3:'☁️',45:'🌫',48:'🌫',
  51:'🌦',53:'🌧',55:'🌧',61:'🌧',63:'🌧',65:'🌧',
  71:'🌨',73:'🌨',75:'❄️',80:'🌦',81:'🌧',82:'⛈',
  95:'⛈',96:'⛈',99:'⛈',
};
const WMO_TEXT = {
  0:'Céu limpo',1:'Poucas nuvens',2:'Parcialmente nublado',3:'Nublado',
  45:'Nevoeiro',48:'Nevoeiro',51:'Garoa leve',53:'Garoa',55:'Garoa densa',
  61:'Chuva leve',63:'Chuva moderada',65:'Chuva forte',
  71:'Neve leve',73:'Neve',75:'Neve forte',
  80:'Pancadas leves',81:'Pancadas',82:'Pancadas fortes',
  95:'Tempestade',96:'Tempestade c/ granizo',99:'Tempestade forte',
};

async function fetchWeather() {
  const { latitude: lat, longitude: lon, city_name } = cfg.weather;
  const url = `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat}&longitude=${lon}` +
    `&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&current_weather=true&timezone=auto&forecast_days=7`;
  try {
    const { status, body } = await httpGet(url);
    if (status !== 200) throw new Error(`HTTP ${status}`);
    const data = JSON.parse(body);
    const cw   = data.current_weather;
    const d    = data.daily;

    const forecast = d.time.map((date, i) => ({
      date,
      code:     d.weathercode[i],
      icon:     WMO_ICON[d.weathercode[i]] || '🌡',
      desc:     WMO_TEXT[d.weathercode[i]] || '',
      hi:       Math.round(d.temperature_2m_max[i]),
      lo:       Math.round(d.temperature_2m_min[i]),
      rain_pct: d.precipitation_probability_max[i] ?? 0,
    }));

    state.weather = {
      city:     city_name,
      temp:     Math.round(cw.temperature),
      icon:     WMO_ICON[forecast[0].code] || '🌡',
      desc:     WMO_TEXT[forecast[0].code] || '',
      forecast,
      updated:  Date.now(),
    };
    console.log(`[weather] OK — ${city_name} ${state.weather.temp}°C`);
  } catch (e) {
    console.error('[weather] Erro:', e.message);
    if (!state.weather) state.weather = { error: e.message };
  }
  broadcast('weather', state.weather);
}

// ─────────────────────────────────────────────────────────────────
//  CÂMBIO — exchangerate-api + frankfurter fallback
// ─────────────────────────────────────────────────────────────────
const CX_META = {
  USD: { flag: '🇺🇸', name: 'Dólar Americano' },
  EUR: { flag: '🇪🇺', name: 'Euro' },
  GBP: { flag: '🇬🇧', name: 'Libra Esterlina' },
  JPY: { flag: '🇯🇵', name: 'Iene Japonês' },
  ARS: { flag: '🇦🇷', name: 'Peso Argentino' },
};

async function fetchCurrency() {
  const { base, pairs } = cfg.currency;
  let rates = null;

  // Tentativa 1: exchangerate-api
  try {
    const { status, body } = await httpGet(`https://api.exchangerate-api.com/v4/latest/${base}`);
    if (status === 200) {
      const data = JSON.parse(body);
      rates = data.rates;
      console.log('[currency] OK via exchangerate-api');
    }
  } catch {}

  // Tentativa 2: frankfurter
  if (!rates) {
    try {
      const pairsStr = pairs.join(',');
      const { status, body } = await httpGet(`https://api.frankfurter.app/latest?from=${base}&to=${pairsStr}`);
      if (status === 200) {
        const data = JSON.parse(body);
        // frankfurter retorna BRL→X, precisamos inverter
        rates = {};
        for (const [k, v] of Object.entries(data.rates)) rates[k] = 1 / v;
        // Simular como se fosse base BRL: X→BRL = 1/rate
        // Já está correto pois invertemos
        console.log('[currency] OK via frankfurter');
      }
    } catch {}
  }

  if (!rates) {
    console.error('[currency] Todas as fontes falharam');
    if (!state.currency) state.currency = { error: 'Indisponível' };
    broadcast('currency', state.currency);
    return;
  }

  const result = pairs.map(code => {
    const raw = rates[code];
    // Se veio do exchangerate-api: rates[USD] = X USD por 1 BRL → R$/USD = 1/raw
    // Se veio do frankfurter (já invertido): rates[USD] = R$/USD diretamente
    const brl = raw < 1 ? (1 / raw) : raw;
    const meta = CX_META[code] || { flag: '💱', name: code };
    return {
      code,
      flag: meta.flag,
      name: meta.name,
      brl:  parseFloat(brl.toFixed(4)),
    };
  });

  state.currency = { pairs: result, updated: Date.now() };
  broadcast('currency', state.currency);
}

// ─────────────────────────────────────────────────────────────────
//  CALENDÁRIO — iCal
// ─────────────────────────────────────────────────────────────────
function parseIcal(raw) {
  const lines  = raw.replace(/\r\n[ \t]/g, '').replace(/\r\n/g, '\n').split('\n');
  const events = [];
  let ev = null;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (line === 'END:VEVENT')   { if (ev?.title && ev?.start) events.push(ev); ev = null; continue; }
    if (!ev) continue;
    const ci = line.indexOf(':');
    if (ci < 0) continue;
    const key = line.slice(0, ci).split(';')[0].toUpperCase();
    const val = line.slice(ci + 1).trim();
    if (key === 'SUMMARY')  ev.title    = val.replace(/\\[,;n]/g, m => m[1] === 'n' ? ' ' : m[1]);
    if (key === 'LOCATION') ev.location = val.replace(/\\[,;n]/g, m => m[1] === 'n' ? ' ' : m[1]);
    if (key === 'DTSTART')  { ev.start = parseIDate(val); ev.allDay = !val.includes('T'); }
    if (key === 'DTEND')    { ev.end   = parseIDate(val); }
    if (key === 'DESCRIPTION') ev.desc = val.slice(0, 120);
  }
  return events;
}

function parseIDate(s) {
  if (!s) return null;
  const y = s.slice(0,4), mo = s.slice(4,6), d = s.slice(6,8);
  if (s.includes('T')) {
    const hh = s.slice(9,11), mm = s.slice(11,13), ss = s.slice(13,15);
    return s.endsWith('Z')
      ? new Date(`${y}-${mo}-${d}T${hh}:${mm}:${ss}Z`).getTime()
      : new Date(`${y}-${mo}-${d}T${hh}:${mm}:${ss}`).getTime();
  }
  return new Date(`${y}-${mo}-${d}T00:00:00`).getTime();
}

async function fetchCalendar() {
  const { ical_urls, days_ahead, max_events } = cfg.calendar;
  const validUrls = ical_urls.filter(u =>
    u && !u.includes('SEU_EMAIL') && u.startsWith('http')
  );

  if (!validUrls.length) {
    state.calendar = { events: [], error: 'Nenhuma URL iCal configurada em config.js' };
    broadcast('calendar', state.calendar);
    return;
  }

  const now   = Date.now();
  const from  = new Date(); from.setHours(0,0,0,0);
  const to    = new Date(from); to.setDate(from.getDate() + days_ahead);
  let allEvents = [];

  for (const url of validUrls) {
    try {
      const { status, body } = await httpGet(url);
      if (status !== 200) throw new Error(`HTTP ${status}`);
      if (!body.includes('BEGIN:VCALENDAR')) throw new Error('Resposta inválida');
      const events = parseIcal(body);
      allEvents = allEvents.concat(events);
      console.log(`[calendar] OK — ${events.length} eventos de ${url.slice(0,60)}…`);
    } catch (e) {
      console.error(`[calendar] Erro em ${url.slice(0,60)}: ${e.message}`);
    }
  }

  // Filtrar, deduplicar e ordenar
  const seen = new Set();
  const filtered = allEvents
    .filter(e => e.start && e.start >= from.getTime() && e.start <= to.getTime())
    .filter(e => {
      const key = `${e.title}|${e.start}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    })
    .sort((a, b) => a.start - b.start)
    .slice(0, max_events)
    .map(e => ({
      title:    e.title,
      start:    e.start,
      end:      e.end || null,
      allDay:   e.allDay,
      location: e.location || null,
    }));

  state.calendar = {
    events:  filtered,
    updated: Date.now(),
    error:   filtered.length === 0 && allEvents.length === 0 ? 'Sem eventos ou erro ao carregar' : null,
  };
  broadcast('calendar', state.calendar);
}

// ─────────────────────────────────────────────────────────────────
//  WebSocket — implementação manual (sem biblioteca)
// ─────────────────────────────────────────────────────────────────
function wsHandshake(req, socket) {
  const key    = req.headers['sec-websocket-key'];
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
}

function wsFrame(data) {
  const payload = Buffer.from(typeof data === 'string' ? data : JSON.stringify(data));
  const len     = payload.length;
  let frame;
  if (len < 126) {
    frame = Buffer.allocUnsafe(2 + len);
    frame[0] = 0x81; frame[1] = len;
    payload.copy(frame, 2);
  } else if (len < 65536) {
    frame = Buffer.allocUnsafe(4 + len);
    frame[0] = 0x81; frame[1] = 126;
    frame.writeUInt16BE(len, 2);
    payload.copy(frame, 4);
  } else {
    frame = Buffer.allocUnsafe(10 + len);
    frame[0] = 0x81; frame[1] = 127;
    frame.writeBigUInt64BE(BigInt(len), 2);
    payload.copy(frame, 10);
  }
  return frame;
}

function wsSend(socket, type, data) {
  try {
    if (!socket.destroyed) socket.write(wsFrame(JSON.stringify({ type, data })));
  } catch {}
}

function broadcast(type, data) {
  for (const socket of clients) wsSend(socket, type, data);
}

function handleWsConnection(socket) {
  clients.add(socket);
  console.log(`[ws] Cliente conectado. Total: ${clients.size}`);

  // Envia estado atual imediatamente
  if (state.weather)  wsSend(socket, 'weather',  state.weather);
  if (state.calendar) wsSend(socket, 'calendar', state.calendar);
  if (state.currency) wsSend(socket, 'currency', state.currency);

  // Ping a cada 30s para manter conexão viva
  const ping = setInterval(() => {
    try {
      if (socket.destroyed) { clearInterval(ping); return; }
      const frame = Buffer.from([0x89, 0x00]); // ping frame
      socket.write(frame);
    } catch { clearInterval(ping); }
  }, 30000);

  // Receber comandos do cliente (ex: refresh manual)
  let buf = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    // Frame mínimo: 2 bytes header + 4 bytes mask
    while (buf.length >= 6) {
      const payloadLen = buf[1] & 0x7f;
      if (payloadLen > 125) { buf = Buffer.alloc(0); break; } // ignora frames longos
      const frameLen = 2 + 4 + payloadLen;
      if (buf.length < frameLen) break;
      const mask    = buf.slice(2, 6);
      const encoded = buf.slice(6, 6 + payloadLen);
      const decoded = Buffer.from(encoded.map((b, i) => b ^ mask[i % 4]));
      buf = buf.slice(frameLen);
      try {
        const msg = JSON.parse(decoded.toString());
        if (msg.cmd === 'refresh') {
          if (msg.what === 'weather')  fetchWeather();
          if (msg.what === 'currency') fetchCurrency();
          if (msg.what === 'calendar') fetchCalendar();
        }
      } catch {}
    }
  });

  socket.on('close', () => {
    clients.delete(socket);
    clearInterval(ping);
    console.log(`[ws] Cliente desconectado. Total: ${clients.size}`);
  });
  socket.on('error', () => {
    clients.delete(socket);
    clearInterval(ping);
  });
}

// ─────────────────────────────────────────────────────────────────
//  Servidor HTTP
// ─────────────────────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.ico':  'image/x-icon',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
};

const server = http.createServer((req, res) => {
  let filePath = path.join(__dirname, 'public',
    req.url === '/' ? 'index.html' : req.url);

  // Segurança: não servir fora de /public
  if (!filePath.startsWith(path.join(__dirname, 'public'))) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const ext  = path.extname(filePath);
    const mime = MIME[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

// Upgrade HTTP → WebSocket
server.on('upgrade', (req, socket, head) => {
  if (req.headers['upgrade'] !== 'websocket') {
    socket.destroy(); return;
  }
  wsHandshake(req, socket);
  handleWsConnection(socket);
});

// ─────────────────────────────────────────────────────────────────
//  Agenda de atualizações
// ─────────────────────────────────────────────────────────────────
async function init() {
  const { weather, calendar, currency } = cfg.refresh;

  // Cargas iniciais em paralelo
  await Promise.allSettled([fetchWeather(), fetchCalendar(), fetchCurrency()]);

  // Timers recorrentes
  setInterval(fetchWeather,  weather  * 60 * 1000);
  setInterval(fetchCalendar, calendar * 60 * 1000);
  setInterval(fetchCurrency, currency * 60 * 1000);
}

// ─────────────────────────────────────────────────────────────────
//  Start
// ─────────────────────────────────────────────────────────────────
server.listen(cfg.server.port, '0.0.0.0', () => {
  const port = cfg.server.port;
  console.log('');
  console.log('  ╔══════════════════════════════════════╗');
  console.log('  ║         Dashboard iniciado!          ║');
  console.log('  ╠══════════════════════════════════════╣');
  console.log(`  ║  Local:   http://localhost:${port}      ║`);
  console.log(`  ║  Rede:    http://IP-DA-MAQUINA:${port}  ║`);
  console.log('  ╚══════════════════════════════════════╝');
  console.log('');
  init();
});
