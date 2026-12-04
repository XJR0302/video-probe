/**
 * 腾讯云 SCF（事件函数）专用：无状态小红书标清 MP4 直链解析。
 * 运行环境：Node.js 18.15 / 20.x（零依赖，直接覆盖默认 index.js 即可）。
 * 绝不接触 ALAPI Token。
 */

const XHS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const ALLOWED_HOSTS = ['xhslink.cn', 'xhslink.com', 'xiaohongshu.com'];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
};

function jsonResp(statusCode, payload) {
  return {
    isBase64Encoded: false,
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(payload),
  };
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
  const method = (event?.httpMethod || event?.requestContext?.http?.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    return { isBase64Encoded: false, statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  const targetUrl =
    event?.queryStringParameters?.url ||
    event?.queryString?.url ||
    new URLSearchParams(event?.rawQueryString || '').get('url') ||
    '';

  if (!targetUrl || !isAllowedXhsUrl(targetUrl)) {
    return jsonResp(400, { ok: false, error: '仅支持小红书链接' });
  }

  try {
    const resp = await fetch(targetUrl, {
      headers: { 'User-Agent': XHS_UA },
      redirect: 'follow',
    });
    if (!resp.ok) {
      return jsonResp(502, { ok: false, error: `上游返回 HTTP ${resp.status}` });
    }
    const html = await resp.text();
    const data = extractSdFromHtml(html);
    if (!data) {
      return jsonResp(404, { ok: false, error: '未在页面中找到标清视频流' });
    }
    return jsonResp(200, { ok: true, ...data });
  } catch (err) {
    return jsonResp(502, { ok: false, error: err?.message || '抓取上游页面失败' });
  }
};
