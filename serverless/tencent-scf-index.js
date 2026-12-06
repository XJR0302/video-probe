/**
 * 腾讯云 SCF（事件函数）专用：无状态小红书标清 MP4 直链解析（带防盗链与单 IP 限流）。
 * 运行环境：Node.js 18.15 / 20.x（零依赖，直接覆盖默认 index.js 即可）。
 * 绝不接触 ALAPI Token。
 */

const XHS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const ALLOWED_HOSTS = ['xhslink.cn', 'xhslink.com', 'xiaohongshu.com'];

const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX_REQ = 15;
const rateBuckets = new Map();

function normalizeHeaders(rawHeaders) {
  const out = {};
  if (!rawHeaders || typeof rawHeaders !== 'object') return out;
  for (const [k, v] of Object.entries(rawHeaders)) {
    out[String(k).toLowerCase()] = Array.isArray(v) ? v[0] : String(v || '');
  }
  return out;
}

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (origin === 'https://zongyejohnson.github.io') return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

function isAllowedReferer(referer) {
  if (!referer) return false;
  if (referer.startsWith('https://zongyejohnson.github.io/')) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(referer);
}

function buildCorsHeaders(allowedOrigin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Origin',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

function jsonResp(statusCode, payload, allowedOrigin = '') {
  return {
    isBase64Encoded: false,
    statusCode,
    headers: buildCorsHeaders(allowedOrigin),
    body: JSON.stringify(payload),
  };
}

function getClientIp(event, headers) {
  const xff = headers['x-forwarded-for'];
  if (xff) return xff.split(',')[0].trim();
  return event?.requestContext?.sourceIp || event?.requestContext?.http?.sourceIp || 'unknown';
}

function checkRateLimit(ip) {
  const now = Date.now();
  if (rateBuckets.size > 500) {
    for (const [k, stamps] of rateBuckets.entries()) {
      const fresh = stamps.filter((t) => now - t < RATE_WINDOW_MS);
      if (fresh.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, fresh);
    }
  }
  const history = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (history.length >= RATE_MAX_REQ) {
    rateBuckets.set(ip, history);
    return false;
  }
  history.push(now);
  rateBuckets.set(ip, history);
  return true;
}

function isAllowedXhsUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

function extractSdFromHtml(html) {
  let title = '';
  const tMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (tMatch) title = tMatch[1].replace(/\s*-\s*小红书\s*$/, '').trim();

  let sdRaw = '';
  const stateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*<\/script>/);
  if (stateMatch) {
    try {
      const state = JSON.parse(stateMatch[1].replace(/:\s*undefined\b/g, ': null'));
      const noteData =
        state?.noteData?.data?.noteData ||
        Object.values(state?.note?.noteDetailMap || {})[0]?.note ||
        {};
      if (typeof noteData.title === 'string' && noteData.title.trim()) {
        title = noteData.title.trim();
      }
      const stream = noteData?.video?.media?.stream || {};
      sdRaw = stream?.h264?.[0]?.masterUrl || stream?.h265?.[0]?.masterUrl || '';
    } catch {}
  }

  if (!sdRaw) {
    const m = html.match(/https?:\\?\/\\?\/sns-video-[a-z0-9-]+\.xhscdn\.com\/stream\/[^"'\\\s<>]+/);
    if (m) sdRaw = m[0];
  }
  if (!sdRaw) return null;

  const cleaned = sdRaw.replace(/\\u002F/g, '/').replace(/\\\//g, '/').trim();
  const parsed = new URL(cleaned);
  if (!parsed.pathname.includes('/stream/')) return null;
  return { sdUrl: `https://sns-video-bd.xhscdn.com${parsed.pathname}`, title };
}

exports.main_handler = async (event) => {
  const headers = normalizeHeaders(event?.headers);
  const origin = headers.origin || '';
  const referer = headers.referer || '';
  const method = (event?.httpMethod || event?.requestContext?.http?.method || 'GET').toUpperCase();

  if (origin) {
    if (!isAllowedOrigin(origin)) {
      return jsonResp(403, { ok: false, error: '禁止未授权来源调用' });
    }
  } else if (!isAllowedReferer(referer)) {
    return jsonResp(403, { ok: false, error: '禁止直接调用' });
  }

  if (method === 'OPTIONS') {
    return {
      isBase64Encoded: false,
      statusCode: 204,
      headers: buildCorsHeaders(origin),
      body: '',
    };
  }

  const clientIp = getClientIp(event, headers);
  if (!checkRateLimit(clientIp)) {
    return jsonResp(429, { ok: false, error: '请求过于频繁，请稍后再试' }, origin);
  }

  const targetUrl =
    event?.queryStringParameters?.url ||
    event?.queryString?.url ||
    new URLSearchParams(event?.rawQueryString || '').get('url') ||
    '';

  if (!targetUrl || !isAllowedXhsUrl(targetUrl)) {
    return jsonResp(400, { ok: false, error: '仅支持小红书链接' }, origin);
  }

  try {
    const resp = await fetch(targetUrl, {
      headers: { 'User-Agent': XHS_UA },
      redirect: 'follow',
    });
    if (!resp.ok) {
      return jsonResp(502, { ok: false, error: `上游返回 HTTP ${resp.status}` }, origin);
    }
    const html = await resp.text();
    const data = extractSdFromHtml(html);
    if (!data) {
      return jsonResp(404, { ok: false, error: '未在页面中找到标清视频流' }, origin);
    }
    return jsonResp(200, { ok: true, ...data }, origin);
  } catch (err) {
    return jsonResp(502, { ok: false, error: err?.message || '抓取上游页面失败' }, origin);
  }
};
