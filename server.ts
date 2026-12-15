import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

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
  res.json({ ok: true, hasServerGeminiKey });
});

// Server-side Gemini fallback route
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
    try {
      interaction = await ai.interactions.create({
        model: usedModel,
        input,
        system_instruction: systemInstruction,
        store: false,
      });
    } catch {
      usedModel = 'gemini-3.5-flash-lite';
      interaction = await ai.interactions.create({
        model: usedModel,
        input,
        system_instruction: systemInstruction,
        store: false,
      });
    }

    const text = interaction.output_text?.trim();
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

app.get('/api/music/search', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.status(400).json({ error: 'Search query q is required.' });
    return;
  }

  try {
    const envYoutubeKey = process.env.YOUTUBE_API_KEY;
    if (envYoutubeKey && envYoutubeKey !== 'YOUR_YOUTUBE_API_KEY') {
      const apiUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=12&q=${encodeURIComponent(
        q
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
            title: item.snippet?.title || 'Untitled Track',
            artist: item.snippet?.channelTitle || 'YouTube',
            durationLabel: 'YouTube',
            thumbnailUrl:
              item.snippet?.thumbnails?.high?.url ||
              item.snippet?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${item.id?.videoId}/hqdefault.jpg`,
          }));
        res.json({ tracks, source: 'youtube-data-api' });
        return;
      }
    }

    // Live YouTube search extraction via ytInitialData
    const ytRes = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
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
      res.status(502).json({ error: 'Unable to parse YouTube search results.' });
      return;
    }

    const parsed = JSON.parse(match[1]) as unknown;
    const tracks: ParsedYoutubeTrack[] = [];
    collectVideoRenderers(parsed, tracks, new Set<string>());

    res.json({ tracks, source: 'youtube-live' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'YouTube search failed.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================================
// Air Built-in Web Relay Proxy (supports Google Search & Google Apps cleanly)
// ============================================================================
const cookieJar = new Map<string, string>();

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

function buildGoogleAppFallbackPage(originalUrl: string, finalUrl: string): string {
  const safeOriginal = originalUrl.replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const safeFinal = finalUrl.replace(/</g, '&lt;').replace(/"/g, '&quot;');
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
      <h1>Google Account Sign-In Required</h1>
      <p>
        This Google Workspace app redirected to Google's sign-in gate (<code>accounts.google.com</code>), which requires first-party browser cookies or a full service-worker proxy (Ultraviolet / Scramjet).
      </p>
      <p class="url">${safeOriginal}</p>
      <div class="actions">
        <a class="btn primary" href="${safeOriginal}" target="_blank" rel="noreferrer">Open App in New Tab</a>
        <a class="btn secondary" href="/api/proxy?url=${encodeURIComponent('https://www.google.com/search?q=google+docs')}">Open Google Search</a>
        <a class="btn secondary" href="/api/proxy?url=${encodeURIComponent('https://translate.google.com')}">Open Google Translate</a>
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

  // Ensure Google Search renders pure HTML results without JS bot-wall redirects
  const isGoogleSearch = isGoogleSearchHost(parsedUrl.hostname);
  if (
    isGoogleSearch &&
    (parsedUrl.pathname === '/' || parsedUrl.pathname === '/search') &&
    !parsedUrl.searchParams.has('gbv')
  ) {
    parsedUrl.searchParams.set('gbv', '1');
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 14000);

    const cookieHeader = cookieJar.get(parsedUrl.hostname) || '';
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

    if (req.method === 'POST' && req.body && typeof req.body === 'object') {
      const formBody = new URLSearchParams();
      for (const [k, v] of Object.entries(req.body as Record<string, unknown>)) {
        formBody.append(k, String(v ?? ''));
      }
      fetchOptions.body = formBody.toString();
      (fetchOptions.headers as Record<string, string>)['Content-Type'] =
        'application/x-www-form-urlencoded';
    }

    const upstream = await fetch(parsedUrl.toString(), fetchOptions);
    clearTimeout(timeout);

    const setCookie = upstream.headers.get('set-cookie');
    if (setCookie) {
      const compactCookie = setCookie
        .split(/,(?=[^;]+=[^;]+)/)
        .map((c) => c.split(';')[0].trim())
        .join('; ');
      if (compactCookie) {
        cookieJar.set(parsedUrl.hostname, compactCookie);
      }
    }

    const finalUrl = upstream.url || parsedUrl.toString();
    let finalHost = parsedUrl.hostname;
    try {
      finalHost = new URL(finalUrl).hostname;
    } catch {
      // Keep original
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

      // Strip XHTML XML prolog/doctype restrictions so injected relay script executes cleanly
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
            <p>${msg.replace(/</g, '&lt;')}</p>
            <p>Some sites require a full service-worker proxy backend (Ultraviolet or Scramjet). You can switch proxy transports above the address bar or configure a live Ultraviolet/Scramjet prefix in Settings.</p>
            <code>${parsedUrl.toString().replace(/</g, '&lt;')}</code>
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Air server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
