import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { Duplex } from 'node:stream';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import * as wisp from '@mercuryworkshop/wisp-js/server';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { baremuxPath } from '@mercuryworkshop/bare-mux/node';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const epoxyPath = path.dirname(require.resolve('@mercuryworkshop/epoxy-transport'));

// Configure Wisp server with safe network defaults
wisp.server.options.allow_private_ips = false;
wisp.server.options.allow_loopback_ips = false;
wisp.server.options.wisp_version = 2;

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Static assets for Scramjet, BareMux, and Epoxy transport
app.use(
  '/scramjet-assets',
  express.static(scramjetPath, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('.wasm')) {
        res.setHeader('Content-Type', 'application/wasm');
      }
    },
  })
);
app.use('/baremux', express.static(baremuxPath));
app.use('/epoxy', express.static(epoxyPath));

const publicDir = path.resolve(__dirname, 'public');
app.get('/sw.js', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(publicDir, 'sw.js'));
});
app.get('/scramjet-bootstrap.js', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(publicDir, 'scramjet-bootstrap.js'));
});

function getServerGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const [, a, b] = ipv4.map(Number);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

app.get('/api/health', (_req: Request, res: Response) => {
  const hasServerGeminiKey = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  res.json({ ok: true, hasServerGeminiKey, wispReady: true });
});

app.get('/api/wisp/status', (req: Request, res: Response) => {
  const protoHeader = req.headers['x-forwarded-proto'];
  const isHttps =
    (typeof protoHeader === 'string' && protoHeader.split(',')[0].trim() === 'https') ||
    req.secure;
  const wsProto = isHttps ? 'wss' : 'ws';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;

  res.json({
    ok: true,
    wispPath: '/wisp/',
    wispUrl: `${wsProto}://${host}/wisp/`,
    scramjetPrefix: '/scramjet/',
    wispVersion: wisp.server.options.wisp_version,
    assetsReady: true,
  });
});

// Server-side Gemini chat route using @google/genai Interactions API
let hydrogenCooldownUntil = 0;

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const data = interaction as {
    output_text?: string;
    outputs?: Array<{ type?: string; text?: string }>;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };

  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (Array.isArray(data.outputs)) {
    const joined = data.outputs
      .map((o) => (typeof o.text === 'string' ? o.text : ''))
      .join('')
      .trim();
    if (joined) return joined;
  }

  if (Array.isArray(data.steps)) {
    for (let i = data.steps.length - 1; i >= 0; i -= 1) {
      const step = data.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const joined = step.content
          .map((c) => (c?.type === 'text' && typeof c.text === 'string' ? c.text : ''))
          .join('')
          .trim();
        if (joined) return joined;
      }
    }
  }

  return '';
}

async function createInteractionWithTimeout(
  ai: GoogleGenAI,
  model: string,
  input: Array<{ type: 'user_input' | 'model_output'; content: Array<{ type: 'text'; text: string }> }>,
  systemInstruction: string,
  timeoutMs: number
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      ai.interactions.create({
        model,
        input,
        system_instruction: systemInstruction,
        store: false,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${model} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

app.post('/api/gemini/chat', async (req: Request, res: Response) => {
  try {
    const ai = getServerGeminiClient();
    if (!ai) {
      res.status(400).json({
        error:
          'No Gemini API key configured. Paste your Gemini API key in Settings or configure GEMINI_API_KEY in AI Studio Secrets.',
      });
      return;
    }

    const { messages } = req.body as {
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    const systemInstruction =
      'You are Air Assistant, a helpful, concise, technically sharp AI assistant built into the Air web hub. Format responses cleanly in Markdown with fenced code blocks where appropriate.';

    const input = messages.map((msg) => ({
      type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: msg.content }],
    }));

    let interaction;
    let usedModel = 'gemini-4-hydrogen';
    const tryHydrogen = Date.now() >= hydrogenCooldownUntil;

    if (tryHydrogen) {
      try {
        interaction = await createInteractionWithTimeout(
          ai,
          'gemini-4-hydrogen',
          input,
          systemInstruction,
          4500
        );
      } catch {
        // Put gemini-4-hydrogen on a short 2-minute cooldown when overloaded/slow
        hydrogenCooldownUntil = Date.now() + 120_000;
        usedModel = 'gemini-3.5-flash-lite';
        interaction = await createInteractionWithTimeout(
          ai,
          usedModel,
          input,
          systemInstruction,
          20000
        );
      }
    } else {
      usedModel = 'gemini-3.5-flash-lite';
      interaction = await createInteractionWithTimeout(
        ai,
        usedModel,
        input,
        systemInstruction,
        20000
      );
    }

    const text = extractInteractionText(interaction);
    if (!text) {
      res.status(502).json({ error: 'Gemini returned an empty response.' });
      return;
    }

    res.json({ text, model: usedModel });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to communicate with Gemini API.';
    res.status(500).json({ error: message });
  }
});

// ============================================================================
// Live YouTube Music Search API (works out of the box, or uses YOUTUBE_API_KEY)
// ============================================================================
interface ParsedYoutubeTrack {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  durationLabel: string;
  thumbnailUrl: string;
}

function collectVideoRenderers(node: unknown, out: ParsedYoutubeTrack[], seen: Set<string>) {
  if (!node || out.length >= 15) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, out, seen);
      if (out.length >= 15) break;
    }
    return;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
      const vr = obj.videoRenderer as {
        videoId?: string;
        title?: { runs?: Array<{ text?: string }>; simpleText?: string };
        ownerText?: { runs?: Array<{ text?: string }> };
        longBylineText?: { runs?: Array<{ text?: string }> };
        lengthText?: { simpleText?: string };
      };
      const videoId = vr.videoId;
      if (videoId && !seen.has(videoId)) {
        seen.add(videoId);
        const title =
          vr.title?.runs?.map((r) => r.text ?? '').join('') ||
          vr.title?.simpleText ||
          'YouTube Track';
        const artist =
          vr.ownerText?.runs?.[0]?.text ||
          vr.longBylineText?.runs?.[0]?.text ||
          'YouTube';
        const durationLabel = vr.lengthText?.simpleText || 'Live';
        out.push({
          id: `yt-${videoId}`,
          videoId,
          title,
          artist,
          durationLabel,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        });
      }
    }
    for (const value of Object.values(obj)) {
      collectVideoRenderers(value, out, seen);
      if (out.length >= 15) break;
    }
  }
}

async function searchYoutubeVideos(
  query: string,
  musicOnly: boolean
): Promise<{ tracks: ParsedYoutubeTrack[]; source: string }> {
  const envYoutubeKey = process.env.YOUTUBE_API_KEY;
  if (envYoutubeKey && envYoutubeKey !== 'YOUR_YOUTUBE_API_KEY') {
    try {
      const catParam = musicOnly ? '&videoCategoryId=10' : '';
      const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true${catParam}&maxResults=15&q=${encodeURIComponent(
        query
      )}&key=${encodeURIComponent(envYoutubeKey)}`;
      const apiRes = await fetch(apiUrl);
      const apiData = (await apiRes.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };
      if (apiRes.ok && Array.isArray(apiData.items)) {
        const tracks = apiData.items
          .filter((item) => item.id?.videoId)
          .map((item) => ({
            id: `yt-${item.id?.videoId}`,
            videoId: item.id?.videoId ?? '',
            title: decodeHtmlEntities(item.snippet?.title || 'Untitled Video'),
            artist: decodeHtmlEntities(item.snippet?.channelTitle || 'YouTube'),
            durationLabel: 'YouTube',
            thumbnailUrl:
              item.snippet?.thumbnails?.high?.url ||
              item.snippet?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${item.id?.videoId}/hqdefault.jpg`,
          }));
        if (tracks.length > 0) {
          return { tracks, source: 'youtube-data-api' };
        }
      }
    } catch {
      // Fall through to live ytInitialData search
    }
  }

  const ytRes = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    }
  );

  const html = await ytRes.text();
  const match =
    /var ytInitialData = (\{[\s\S]*?\});<\/script>/.exec(html) ||
    /window\["ytInitialData"\] = (\{[\s\S]*?\});/.exec(html);

  if (!match?.[1]) {
    throw new Error('Unable to parse YouTube search results.');
  }

  const parsed = JSON.parse(match[1]) as unknown;
  const tracks: ParsedYoutubeTrack[] = [];
  collectVideoRenderers(parsed, tracks, new Set<string>());

  return { tracks, source: 'youtube-live' };
}

app.get('/api/music/search', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.status(400).json({ error: 'Search query q is required.' });
    return;
  }

  try {
    const result = await searchYoutubeVideos(q, true);
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'YouTube search failed.';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/youtube/search', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' && req.query.q.trim()
    ? req.query.q.trim()
    : 'trending music videos tech gaming';

  try {
    const result = await searchYoutubeVideos(q, false);
    res.json({ videos: result.tracks, source: result.source });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'YouTube search failed.';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/youtube/video', async (req: Request, res: Response) => {
  const id = typeof req.query.v === 'string' ? req.query.v.trim() : '';
  if (!/^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
    res.status(400).json({ error: 'Valid YouTube video id v is required.' });
    return;
  }

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${id}`
    )}&format=json`;
    const r = await fetch(oembedUrl);
    if (!r.ok) {
      res.json({
        video: {
          id: `yt-${id}`,
          videoId: id,
          title: `YouTube Video (${id})`,
          artist: 'YouTube',
          durationLabel: 'Video',
          thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        },
      });
      return;
    }
    const info = (await r.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    res.json({
      video: {
        id: `yt-${id}`,
        videoId: id,
        title: info.title || `YouTube Video (${id})`,
        artist: info.author_name || 'YouTube',
        durationLabel: 'YouTube',
        thumbnailUrl: info.thumbnail_url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Video lookup failed.' });
  }
});

// ============================================================================
// Live Google Translate Endpoint (no OAuth required)
// ============================================================================
app.post('/api/google/translate', async (req: Request, res: Response) => {
  const { q, sl = 'auto', tl = 'es' } = (req.body || {}) as {
    q?: string;
    sl?: string;
    tl?: string;
  };
  const text = typeof q === 'string' ? q.trim() : '';
  if (!text) {
    res.status(400).json({ error: 'Text q is required.' });
    return;
  }

  try {
    const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const upstream = await fetch(endpoint);
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: `Translate upstream returned ${upstream.status}` });
      return;
    }
    const payload = (await upstream.json()) as [Array<[string, ...unknown[]]>, unknown, string?];
    const translatedText = Array.isArray(payload?.[0])
      ? payload[0].map((seg) => (Array.isArray(seg) ? String(seg[0] ?? '') : '')).join('')
      : '';
    const detectedSourceLang = typeof payload?.[2] === 'string' ? payload[2] : '';

    res.json({ translatedText, detectedSourceLang });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Google Translate request failed.',
    });
  }
});

// ============================================================================
// Air Built-in Web Relay Proxy (supports Google Search & Web Pages cleanly)
// ============================================================================
const cookieJar = new Map<string, Map<string, string>>();

function getCookieDomainKey(hostname: string): string {
  const h = hostname.toLowerCase();
  if (h === 'google.com' || h.endsWith('.google.com')) return 'google.com';
  return h;
}

function getCookiesForHost(hostname: string): string {
  const jar = cookieJar.get(getCookieDomainKey(hostname));
  if (!jar || jar.size === 0) return '';
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function storeCookiesForHost(hostname: string, setCookieHeader: string): void {
  const key = getCookieDomainKey(hostname);
  const jar = cookieJar.get(key) ?? new Map<string, string>();
  const parts = setCookieHeader.split(/,(?=[^;,\s]+=[^;]+)/);
  for (const rawCookie of parts) {
    const firstPair = rawCookie.split(';')[0]?.trim();
    if (!firstPair) continue;
    const eqIdx = firstPair.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = firstPair.slice(0, eqIdx).trim();
    const val = firstPair.slice(eqIdx + 1).trim();
    if (name) jar.set(name, val);
  }
  cookieJar.set(key, jar);
}

function isGoogleSearchHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'google.com' || h === 'www.google.com' || /^www\.google\.[a-z.]+$/.test(h);
}

function isGoogleWorkspaceAppHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'docs.google.com' ||
    h === 'drive.google.com' ||
    h === 'sheets.google.com' ||
    h === 'slides.google.com' ||
    h === 'classroom.google.com' ||
    h === 'mail.google.com' ||
    h === 'calendar.google.com' ||
    h === 'accounts.google.com'
  );
}

function unwrapGoogleRedirect(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (isGoogleSearchHost(u.hostname) && u.pathname === '/url') {
      const q = u.searchParams.get('q') || u.searchParams.get('url');
      if (q && (q.startsWith('http://') || q.startsWith('https://'))) {
        return q;
      }
    }
  } catch {
    // Ignore parse error
  }
  return rawUrl;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function buildGoogleSearchLandingHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Google Search — Air Proxy</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
        background: #ffffff;
        color: #202124;
        padding: 24px;
      }
      .logo {
        font-size: 56px;
        font-weight: 700;
        letter-spacing: -2px;
        margin-bottom: 24px;
        user-select: none;
      }
      .g1 { color: #4285F4; }
      .g2 { color: #EA4335; }
      .g3 { color: #FBBC05; }
      .g4 { color: #4285F4; }
      .g5 { color: #34A853; }
      .g6 { color: #EA4335; }
      form {
        width: 100%;
        max-width: 580px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 18px;
      }
      .search-box {
        width: 100%;
        display: flex;
        align-items: center;
        border: 1px solid #dfe1e5;
        border-radius: 24px;
        padding: 4px 16px;
        box-shadow: 0 1px 6px rgba(32, 33, 36, 0.08);
      }
      .search-box input {
        flex: 1;
        height: 38px;
        border: none;
        outline: none;
        font-size: 16px;
        background: transparent;
      }
      .buttons {
        display: flex;
        gap: 12px;
        flex-wrap: wrap;
        justify-content: center;
      }
      button {
        background: #f8f9fa;
        border: 1px solid #f8f9fa;
        border-radius: 6px;
        color: #3c4043;
        font-size: 14px;
        padding: 9px 18px;
        cursor: pointer;
      }
      button:hover {
        border-color: #dadce0;
        box-shadow: 0 1px 1px rgba(0, 0, 0, 0.08);
      }
    </style>
  </head>
  <body>
    <div class="logo" aria-label="Google">
      <span class="g1">G</span><span class="g2">o</span><span class="g3">o</span><span class="g4">g</span><span class="g5">l</span><span class="g6">e</span>
    </div>
    <form id="gsearch">
      <div class="search-box">
        <input id="q" type="text" autofocus placeholder="Search Google via Air Proxy..." />
      </div>
      <div class="buttons">
        <button type="submit">Google Search</button>
      </div>
    </form>
    <script>
      try {
        window.parent.postMessage({ type: 'air-proxy-navigate', url: 'https://www.google.com/' }, '*');
      } catch (_) {}
      document.getElementById('gsearch').addEventListener('submit', function (e) {
        e.preventDefault();
        var q = (document.getElementById('q').value || '').trim();
        if (!q) return;
        var target = 'https://www.google.com/search?q=' + encodeURIComponent(q);
        window.location.href = '/api/proxy?url=' + encodeURIComponent(target);
      });
    </script>
  </body>
</html>`;
}

async function fetchFallbackSearchResultsHtml(query: string): Promise<string> {
  const bingUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
  const bingRes = await fetch(bingUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  const bingHtml = await bingRes.text();

  const results: Array<{ title: string; url: string; snippet: string }> = [];
  const blockRegex = /<li[^>]*class="[^"]*b_algo[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(bingHtml)) !== null && results.length < 12) {
    const block = match[1];
    const linkMatch = /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!linkMatch) continue;
    let href = decodeHtmlEntities(linkMatch[1]);
    if (href.includes('bing.com/ck/a')) {
      try {
        const uParam = new URL(href).searchParams.get('u');
        if (uParam && uParam.startsWith('a1')) {
          const decoded = Buffer.from(uParam.slice(2), 'base64').toString('utf8');
          if (decoded.startsWith('http')) href = decoded;
        }
      } catch {
        // Keep href as-is
      }
    }
    const title = decodeHtmlEntities(linkMatch[2].replace(/<[^>]+>/g, '').trim());
    const snippetMatch = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    const snippet = snippetMatch
      ? decodeHtmlEntities(snippetMatch[1].replace(/<[^>]+>/g, '').trim())
      : '';
    if (href.startsWith('http') && title) {
      results.push({ title, url: href, snippet });
    }
  }

  const targetSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  const cardsHtml =
    results.length > 0
      ? results
          .map(
            (r) => `
          <div class="result">
            <div class="url">${escapeHtml(r.url)}</div>
            <a href="/api/proxy?url=${encodeURIComponent(r.url)}">${escapeHtml(r.title)}</a>
            ${r.snippet ? `<p>${escapeHtml(r.snippet)}</p>` : ''}
          </div>`
          )
          .join('\n')
      : `<p class="empty">No web results returned for "${escapeHtml(query)}". Try another search query.</p>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(query)} - Google Search</title>
    <style>
      body {
        margin: 0;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
        background: #ffffff;
        color: #202124;
      }
      header {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 16px 24px;
        border-bottom: 1px solid #ebebeb;
        flex-wrap: wrap;
      }
      .brand {
        font-size: 24px;
        font-weight: 700;
        text-decoration: none;
        letter-spacing: -1px;
      }
      .g1 { color: #4285F4; }
      .g2 { color: #EA4335; }
      .g3 { color: #FBBC05; }
      .g4 { color: #4285F4; }
      .g5 { color: #34A853; }
      .g6 { color: #EA4335; }
      form {
        flex: 1;
        min-width: 220px;
        max-width: 620px;
        display: flex;
        gap: 8px;
      }
      input {
        flex: 1;
        height: 40px;
        padding: 0 16px;
        border: 1px solid #dfe1e5;
        border-radius: 20px;
        font-size: 15px;
        outline: none;
      }
      button {
        height: 40px;
        padding: 0 18px;
        border: none;
        border-radius: 20px;
        background: #1a73e8;
        color: #fff;
        font-weight: 600;
        font-size: 14px;
        cursor: pointer;
      }
      main {
        max-width: 740px;
        padding: 20px 24px 48px;
      }
      .result {
        margin-bottom: 24px;
      }
      .result .url {
        font-size: 12px;
        color: #4d5156;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        margin-bottom: 3px;
      }
      .result a {
        font-size: 19px;
        color: #1a0dab;
        text-decoration: none;
        font-weight: 500;
      }
      .result a:hover { text-decoration: underline; }
      .result p {
        margin: 5px 0 0;
        font-size: 14px;
        line-height: 1.5;
        color: #4d5156;
      }
      .empty { color: #5f6368; font-size: 14px; }
    </style>
  </head>
  <body>
    <header>
      <a class="brand" href="/api/proxy?url=${encodeURIComponent('https://www.google.com/')}">
        <span class="g1">G</span><span class="g2">o</span><span class="g3">o</span><span class="g4">g</span><span class="g5">l</span><span class="g6">e</span>
      </a>
      <form id="qform">
        <input id="qinput" type="text" value="${escapeHtml(query)}" />
        <button type="submit">Search</button>
      </form>
    </header>
    <main>
      ${cardsHtml}
    </main>
    <script>
      try {
        window.parent.postMessage({ type: 'air-proxy-navigate', url: ${JSON.stringify(targetSearchUrl)} }, '*');
      } catch (_) {}
      document.getElementById('qform').addEventListener('submit', function (e) {
        e.preventDefault();
        var val = (document.getElementById('qinput').value || '').trim();
        if (!val) return;
        window.location.href = '/api/proxy?url=' + encodeURIComponent('https://www.google.com/search?q=' + encodeURIComponent(val));
      });
    </script>
  </body>
</html>`;
}

function buildGoogleAppFallbackPage(originalUrl: string, finalUrl: string): string {
  const safeOriginal = escapeHtml(originalUrl);
  const safeFinal = escapeHtml(finalUrl);
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Google App — Air Proxy</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: system-ui, -apple-system, sans-serif;
        background: linear-gradient(155deg, #0f172a, #1e293b);
        color: #f1f5f9;
        padding: 24px;
      }
      .card {
        max-width: 560px;
        width: 100%;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 18px;
        padding: 28px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
      }
      h1 { margin: 0 0 8px; font-size: 20px; }
      p { margin: 0 0 14px; color: #cbd5e1; font-size: 14px; line-height: 1.55; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
      a.btn {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 10px 16px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
        text-decoration: none;
      }
      a.primary { background: #0284c7; color: #ffffff; }
      a.secondary { background: rgba(148, 163, 184, 0.16); color: #f1f5f9; border: 1px solid rgba(148, 163, 184, 0.28); }
      .url { font-family: monospace; font-size: 12px; color: #7dd3fc; word-break: break-all; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Google Account Sign-In Gate</h1>
      <p>
        This raw web URL redirected to Google&apos;s sign-in wall (<code>accounts.google.com</code>). Use Air&apos;s integrated Google Workspace view or open directly in a signed-in Google browser tab.
      </p>
      <p class="url">${safeOriginal}</p>
      <div class="actions">
        <a class="btn primary" href="${safeOriginal}" target="_blank" rel="noreferrer">Open App in New Tab</a>
        <a class="btn secondary" href="/api/proxy?url=${encodeURIComponent('https://www.google.com/')}">Open Google Search</a>
        <a class="btn secondary" href="/api/proxy?url=${encodeURIComponent('https://scholar.google.com')}">Open Google Scholar</a>
      </div>
      <p style="margin-top:16px;font-size:12px;color:#94a3b8;">Redirected to: ${safeFinal}</p>
    </div>
  </body>
</html>`;
}

async function handleProxyRequest(req: Request, res: Response) {
  const targetParam = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!targetParam) {
    res.status(400).send('Missing url query parameter.');
    return;
  }

  let parsedUrl: URL;
  try {
    const initial =
      targetParam.startsWith('http://') || targetParam.startsWith('https://')
        ? targetParam
        : `https://${targetParam}`;
    parsedUrl = new URL(unwrapGoogleRedirect(initial));
  } catch {
    res.status(400).send('Invalid target URL.');
    return;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    res.status(400).send('Only HTTP and HTTPS protocols are supported.');
    return;
  }

  if (isBlockedHostname(parsedUrl.hostname)) {
    res.status(403).send('Access to private or local network addresses is restricted.');
    return;
  }

  const isGoogleSearch = isGoogleSearchHost(parsedUrl.hostname);
  // Google Search root homepage renders cleanly right away without triggering Google sorry/429
  if (
    isGoogleSearch &&
    (parsedUrl.pathname === '/' || parsedUrl.pathname === '/webhp') &&
    !parsedUrl.searchParams.get('q')
  ) {
    res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(buildGoogleSearchLandingHtml());
    return;
  }

  if (isGoogleSearch && parsedUrl.pathname === '/search' && !parsedUrl.searchParams.has('gbv')) {
    parsedUrl.searchParams.set('gbv', '1');
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);

    const cookieHeader = getCookiesForHost(parsedUrl.hostname);
    const userAgent = isGoogleSearch
      ? 'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1; Trident/5.0)'
      : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

    const fetchOptions: RequestInit = {
      method: req.method === 'POST' ? 'POST' : 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
    };

    if (req.method === 'POST' && req.body !== undefined) {
      if (typeof req.body === 'string') {
        fetchOptions.body = req.body;
        (fetchOptions.headers as Record<string, string>)['Content-Type'] =
          req.headers['content-type'] || 'text/plain;charset=UTF-8';
      } else if (typeof req.body === 'object' && req.body !== null) {
        const reqCt = req.headers['content-type'] || '';
        if (reqCt.includes('application/json')) {
          fetchOptions.body = JSON.stringify(req.body);
          (fetchOptions.headers as Record<string, string>)['Content-Type'] = 'application/json';
        } else {
          const formBody = new URLSearchParams();
          for (const [k, v] of Object.entries(req.body as Record<string, unknown>)) {
            formBody.append(k, String(v ?? ''));
          }
          fetchOptions.body = formBody.toString();
          (fetchOptions.headers as Record<string, string>)['Content-Type'] =
            'application/x-www-form-urlencoded';
        }
      }
    }

    const upstream = await fetch(parsedUrl.toString(), fetchOptions);
    clearTimeout(timeout);

    const setCookie = upstream.headers.get('set-cookie');
    if (setCookie) {
      storeCookiesForHost(parsedUrl.hostname, setCookie);
    }

    const finalUrl = upstream.url || parsedUrl.toString();
    let finalHost = parsedUrl.hostname;
    let finalPath = parsedUrl.pathname;
    try {
      const fu = new URL(finalUrl);
      finalHost = fu.hostname;
      finalPath = fu.pathname;
    } catch {
      // Keep original
    }

    // If Google Search hit /sorry/index or 429 rate-limit from Cloud IP, serve fallback search results
    if (
      isGoogleSearch &&
      (upstream.status === 429 || finalPath.startsWith('/sorry'))
    ) {
      const q = parsedUrl.searchParams.get('q') || '';
      if (!q.trim()) {
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(buildGoogleSearchLandingHtml());
        return;
      }
      const fallbackHtml = await fetchFallbackSearchResultsHtml(q.trim());
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(fallbackHtml);
      return;
    }

    // If an authenticated Google Workspace app hit accounts.google.com sign-in, show clean helper card
    if (
      isGoogleWorkspaceAppHost(parsedUrl.hostname) &&
      finalHost.toLowerCase() === 'accounts.google.com'
    ) {
      res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(buildGoogleAppFallbackPage(parsedUrl.toString(), finalUrl));
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'text/html; charset=utf-8';
    res.status(upstream.status);

    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
      let html = await upstream.text();

      html = html.replace(/<\?xml[\s\S]*?\?>/gi, '');
      html = html.replace(/<meta[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '');
      html = html.replace(/<meta[^>]*http-equiv=["']?X-Frame-Options["']?[^>]*>/gi, '');

      const baseTag = `<base href="${finalUrl.replace(/"/g, '&quot;')}" />`;
      const relayHelperScript = `<script>
        (function () {
          var currentUrl = ${JSON.stringify(finalUrl)};
          try {
            window.parent.postMessage({ type: 'air-proxy-navigate', url: currentUrl }, '*');
          } catch (_) {}

          function resolveProxyTarget(rawHref) {
            if (!rawHref) return null;
            var u = new URL(rawHref, currentUrl);
            if ((u.hostname === 'www.google.com' || u.hostname === 'google.com') && u.pathname === '/url') {
              var inner = u.searchParams.get('q') || u.searchParams.get('url');
              if (inner && (inner.startsWith('http://') || inner.startsWith('https://'))) {
                return inner;
              }
            }
            return u.toString();
          }

          var nativeFetch = window.fetch;
          if (nativeFetch) {
            window.fetch = function (input, init) {
              try {
                var raw = typeof input === 'string' ? input : input && input.url ? input.url : '';
                if (raw && !raw.startsWith('/api/proxy') && !raw.startsWith('data:') && !raw.startsWith('blob:')) {
                  var resolved = new URL(raw, currentUrl);
                  if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
                    return nativeFetch.call(window, '/api/proxy?url=' + encodeURIComponent(resolved.toString()), init);
                  }
                }
              } catch (_) {}
              return nativeFetch.call(window, input, init);
            };
          }

          var origXhrOpen = XMLHttpRequest.prototype.open;
          XMLHttpRequest.prototype.open = function (method, url) {
            try {
              if (typeof url === 'string' && !url.startsWith('/api/proxy') && !url.startsWith('data:') && !url.startsWith('blob:')) {
                var resolved = new URL(url, currentUrl);
                if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
                  arguments[1] = '/api/proxy?url=' + encodeURIComponent(resolved.toString());
                }
              }
            } catch (_) {}
            return origXhrOpen.apply(this, arguments);
          };

          document.addEventListener('click', function (e) {
            var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
            if (!a) return;
            var href = a.getAttribute('href') || '';
            if (href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:')) return;
            try {
              var resolved = resolveProxyTarget(href);
              if (resolved && (resolved.startsWith('http://') || resolved.startsWith('https://'))) {
                e.preventDefault();
                window.location.href = '/api/proxy?url=' + encodeURIComponent(resolved);
              }
            } catch (_) {}
          }, true);

          document.addEventListener('submit', function (e) {
            var form = e.target;
            if (!form || form.tagName !== 'FORM') return;
            try {
              var actionAttr = form.getAttribute('action') || currentUrl;
              var target = new URL(actionAttr, currentUrl);
              var method = (form.getAttribute('method') || 'GET').toUpperCase();
              if (method === 'GET') {
                e.preventDefault();
                var fd = new FormData(form);
                fd.forEach(function (val, key) {
                  target.searchParams.set(key, String(val));
                });
                window.location.href = '/api/proxy?url=' + encodeURIComponent(target.toString());
              } else {
                form.setAttribute('action', '/api/proxy?url=' + encodeURIComponent(target.toString()));
              }
            } catch (_) {}
          }, true);
        })();
      </script>`;

      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (match) => `${match}\n${baseTag}`);
      } else {
        html = `${baseTag}\n${html}`;
      }

      if (/<\/body>/i.test(html)) {
        html = html.replace(/<\/body>/i, `${relayHelperScript}\n</body>`);
      } else {
        html = `${html}\n${relayHelperScript}`;
      }

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
      return;
    }

    const arrayBuffer = await upstream.arrayBuffer();
    res.setHeader('Content-Type', contentType);
    res.send(Buffer.from(arrayBuffer));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach target host.';
    res.status(502).setHeader('Content-Type', 'text/html; charset=utf-8').send(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            body {
              margin: 0;
              min-height: 100vh;
              display: flex;
              align-items: center;
              justify-content: center;
              font-family: system-ui, -apple-system, sans-serif;
              background: #0f172a;
              color: #e2e8f0;
              padding: 24px;
            }
            .box {
              max-width: 520px;
              background: rgba(30, 41, 59, 0.85);
              border: 1px solid rgba(148, 163, 184, 0.25);
              border-radius: 16px;
              padding: 28px;
            }
            h2 { margin: 0 0 8px; font-size: 18px; }
            p { margin: 0 0 12px; color: #94a3b8; font-size: 14px; line-height: 1.5; }
            code { font-size: 12px; color: #7dd3fc; word-break: break-all; }
          </style>
        </head>
        <body>
          <div class="box">
            <h2>Air Relay could not load this page</h2>
            <p>${escapeHtml(msg)}</p>
            <p>Some sites require a full service-worker proxy backend (Scramjet + Wisp). You can switch proxy transports above the address bar or configure a custom prefix in Settings.</p>
            <code>${escapeHtml(parsedUrl.toString())}</code>
          </div>
        </body>
      </html>
    `);
  }
}

app.get('/api/proxy', handleProxyRequest);
app.post('/api/proxy', handleProxyRequest);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  server.on('upgrade', (req, socket: Duplex, head) => {
    const rawUrl = req.url || '';
    if (rawUrl.startsWith('/wisp')) {
      const [pathname, query] = rawUrl.split('?');
      if (!pathname.endsWith('/')) {
        req.url = `${pathname}/${query ? `?${query}` : ''}`;
      }
      wisp.server.routeRequest(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Air server & Wisp backend running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
