// מעקב אישי — שרת התראות (Cloudflare Worker)
//
// שולח התראות Web Push לאייפון ולמחשב בשעות שהגדרת באפליקציה,
// ולא שולח בשבת ובחג (לפי Hebcal והעיר שבחרת).
//
// מה צריך להגדיר ב-Cloudflare (ההוראות המלאות ב"הוראות התקנה.md"):
//   KV namespace עם השם KV         (Bindings ← KV namespace, Variable name: KV)
//   SECRET          מפתח סודי, אותו מפתח שמדביקים באפליקציה (Variables and Secrets, סוג Secret)
//   VAPID_SUBJECT   mailto: עם המייל שלך, למשל mailto:me@example.com
//   Cron Trigger:   */5 * * * *      (כל 5 דקות)

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Secret',
      'Access-Control-Max-Age': '86400',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...JSON_HEADERS, ...cors } });

    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/') return new Response('מעקב אישי: שרת ההתראות פועל.', { headers: { 'Content-Type': 'text/plain; charset=utf-8', ...cors } });
    if (req.method !== 'POST') return reply({ ok: false, error: 'method' }, 405);
    if (!env.SECRET || req.headers.get('X-Secret') !== env.SECRET) return reply({ ok: false, error: 'unauthorized' }, 401);
    if (!env.KV) return reply({ ok: false, error: 'חסר חיבור KV בשם KV בהגדרות ה-Worker' }, 500);

    let body = {};
    try { body = await req.json(); } catch { body = {}; }

    try {
      switch (url.pathname) {
        case '/ping': {
          const subs = await getSubs(env);
          return reply({ ok: true, devices: subs.map((s) => s.device) });
        }
        case '/vapid': {
          const v = await getVapid(env);
          return reply({ ok: true, publicKey: v.publicKey });
        }
        case '/subscribe': {
          const sub = body.subscription;
          if (!sub || !sub.endpoint || !sub.keys) return reply({ ok: false, error: 'חסר מנוי' }, 400);
          const subs = (await getSubs(env)).filter((s) => s.endpoint !== sub.endpoint);
          subs.push({ endpoint: sub.endpoint, keys: sub.keys, device: String(body.device || 'מכשיר'), added: Date.now() });
          await env.KV.put('subs', JSON.stringify(subs));
          return reply({ ok: true, devices: subs.length });
        }
        case '/unsubscribe': {
          const subs = (await getSubs(env)).filter((s) => s.endpoint !== body.endpoint);
          await env.KV.put('subs', JSON.stringify(subs));
          return reply({ ok: true });
        }
        case '/config': {
          const cfg = {
            notifications: Array.isArray(body.notifications) ? body.notifications : [],
            noShabbat: body.noShabbat !== false,
            geonameid: Number(body.geonameid) || 281184,
            tz: body.tz || 'Asia/Jerusalem',
          };
          await env.KV.put('config', JSON.stringify(cfg));
          return reply({ ok: true });
        }
        case '/done': {
          if (/^\d{4}-\d{2}-\d{2}$/.test(String(body.date))) await env.KV.put('done:' + body.date, '1', { expirationTtl: 3 * 86400 });
          return reply({ ok: true });
        }
        case '/test': {
          const r = await sendAll(env, { title: 'מעקב אישי', body: 'ההתראות עובדות ✓', hash: '#/home', tag: 'test' });
          return reply({ ok: true, ...r });
        }
        default:
          return reply({ ok: false, error: 'not found' }, 404);
      }
    } catch (e) {
      return reply({ ok: false, error: String(e && e.message || e) }, 500);
    }
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(tick(env));
  },
};

// ---------------------------------------------------------------- schedule

async function tick(env) {
  const cfg = JSON.parse((await env.KV.get('config')) || 'null');
  if (!cfg || !cfg.notifications.length) return;
  const now = new Date();
  const { date, dow, minutes } = localParts(now, cfg.tz);
  const due = cfg.notifications.filter((n) => {
    if (!n.active || !/^\d{1,2}:\d{2}$/.test(n.time || '')) return false;
    if (Array.isArray(n.days) && !n.days.includes(dow)) return false;
    const [h, m] = n.time.split(':').map(Number);
    const diff = minutes - (h * 60 + m);
    return diff >= 0 && diff < 5;
  });
  if (!due.length) return;
  if (cfg.noShabbat && (await isShabbatOrChag(env, cfg.geonameid, now, date))) return;
  const done = await env.KV.get('done:' + date);
  for (const n of due) {
    const key = `sent:${n.id}:${date}`;
    if (await env.KV.get(key)) continue;
    if (n.kind === 'checkin' && n.onlyIfEmpty && done) continue;
    await env.KV.put(key, '1', { expirationTtl: 2 * 86400 });
    const open = n.open || (n.kind === 'checkin' ? 'update' : 'home');
    await sendAll(env, { title: n.title || 'מעקב אישי', body: n.body || '', hash: '#/' + open, tag: n.id });
  }
}

function localParts(d, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short',
  }).formatToParts(d).map((p) => [p.type, p.value]));
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  const hour = Number(parts.hour) % 24;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, dow, minutes: hour * 60 + Number(parts.minute) };
}

function addDays(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Shabbat or Yom Tov right now: the last candle/havdalah event before now was candle lighting. */
async function isShabbatOrChag(env, geo, now, date) {
  const key = `hebcal:${geo}:${date}`;
  let events = JSON.parse((await env.KV.get(key)) || 'null');
  if (!events) {
    const url = `https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&c=on&M=on&i=on&geonameid=${geo}&start=${addDays(date, -3)}&end=${addDays(date, 1)}`;
    const res = await fetch(url);
    if (!res.ok) return false; // if Hebcal is down, don't block reminders
    const j = await res.json();
    events = (j.items || []).filter((it) => it.category === 'candles' || it.category === 'havdalah')
      .map((it) => ({ c: it.category, t: Date.parse(it.date) }));
    await env.KV.put(key, JSON.stringify(events), { expirationTtl: 12 * 3600 });
  }
  const past = events.filter((e) => e.t <= now.getTime()).sort((a, b) => b.t - a.t);
  return !!past.length && past[0].c === 'candles';
}

// ---------------------------------------------------------------- push

async function getSubs(env) {
  return JSON.parse((await env.KV.get('subs')) || '[]');
}

async function sendAll(env, payload) {
  const subs = await getSubs(env);
  const vapid = await getVapid(env);
  let sent = 0;
  const gone = [];
  const errors = [];
  for (const s of subs) {
    try {
      const status = await sendPush(env, vapid, s, JSON.stringify(payload));
      if (status === 404 || status === 410) gone.push(s.endpoint);
      else if (status >= 200 && status < 300) sent++;
      else errors.push(`${s.device}: ${status}`);
    } catch (e) {
      errors.push(`${s.device}: ${e.message}`);
    }
  }
  if (gone.length) await env.KV.put('subs', JSON.stringify(subs.filter((s) => !gone.includes(s.endpoint))));
  return { sent, devices: subs.length, removed: gone.length, errors };
}

async function getVapid(env) {
  const saved = JSON.parse((await env.KV.get('vapid')) || 'null');
  if (saved) return saved;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const v = { privateJwk: jwk, publicKey: b64u(raw) };
  await env.KV.put('vapid', JSON.stringify(v));
  return v;
}

async function vapidAuth(env, vapid, endpoint) {
  const aud = new URL(endpoint).origin;
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({
    aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:admin@example.com',
  })}`;
  const key = await crypto.subtle.importKey('jwk', vapid.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned)));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${vapid.publicKey}`;
}

/** RFC 8291 (aes128gcm) payload encryption + RFC 8292 VAPID. Returns the HTTP status. */
async function sendPush(env, vapid, sub, text) {
  const uaPublic = fromB64u(sub.keys.p256dh);
  const auth = fromB64u(sub.keys.auth);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));

  const te = new TextEncoder();
  const ikm = await hkdf(auth, ecdh, concat(te.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);

  const plain = concat(te.encode(text), new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plain));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  const body = concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);

  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuth(env, vapid, sub.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'normal',
    },
    body,
  });
  return res.status;
}

async function hkdf(salt, ikm, info, length) {
  const sKey = await crypto.subtle.importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const prk = new Uint8Array(await crypto.subtle.sign('HMAC', sKey, ikm));
  const pKey = await crypto.subtle.importKey('raw', prk, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const okm = new Uint8Array(await crypto.subtle.sign('HMAC', pKey, concat(info, new Uint8Array([1]))));
  return okm.slice(0, length);
}

function concat(...arrs) {
  const out = new Uint8Array(arrs.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const a of arrs) { out.set(a, o); o += a.length; }
  return out;
}
function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64u(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
