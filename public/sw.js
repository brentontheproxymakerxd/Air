/* eslint-disable no-restricted-globals */
importScripts('/scramjet-assets/scramjet_bundled.js', '/epoxy/index.js');

function normalizePrefix(raw) {
  let p = typeof raw === 'string' && raw.trim() ? raw.trim() : '/scramjet/';
  if (!p.startsWith('/')) p = '/' + p;
  if (!p.endsWith('/')) p = p + '/';
  return p;
}

function normalizeWispUrl(raw) {
  const fallback =
    (self.location.protocol === 'https:' ? 'wss://' : 'ws://') +
    self.location.host +
    '/wisp/';
  if (typeof raw !== 'string' || !raw.trim()) {
    return fallback;
  }
  const trimmed = raw.trim();
  return trimmed.endsWith('/') ? trimmed : trimmed + '/';
}

function codecEncode(input) {
  if (!input) return '';
  return encodeURIComponent(input);
}

function codecDecode(input) {
  if (!input) return '';
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}

let activePrefix = '/scramjet/';
let activeWispUrl = normalizeWispUrl('');
let runtime = null;

function createEpoxyWrapper(wispUrl) {
  const EpoxyCtor = self.EpoxyTransport?.default || self.EpoxyTransport;
  if (!EpoxyCtor) {
    throw new Error('EpoxyTransport failed to load in service worker.');
  }
  const rawTransport = new EpoxyCtor({
    wisp: wispUrl,
    wisp_v2: true,
  });
  const initPromise = rawTransport.init();

  return {
    initPromise,
    rawTransport,
    transport: {
      get ready() {
        return rawTransport.ready;
      },
      init: () => initPromise,
      async request(remote, method, body, headers, signal) {
        if (!rawTransport.ready) {
          await initPromise;
        }
        return rawTransport.request(remote, method, body, headers, signal);
      },
      connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
        if (rawTransport.ready) {
          return rawTransport.connect(
            url,
            protocols,
            requestHeaders,
            onopen,
            onmessage,
            onclose,
            onerror
          );
        }
        let sendFn = null;
        let closeFn = null;
        const queued = [];
        let queuedClose = null;

        initPromise
          .then(() => {
            const pair = rawTransport.connect(
              url,
              protocols,
              requestHeaders,
              onopen,
              onmessage,
              onclose,
              onerror
            );
            sendFn = pair[0];
            closeFn = pair[1];
            while (queued.length > 0) {
              sendFn(queued.shift());
            }
            if (queuedClose) {
              closeFn(queuedClose[0], queuedClose[1]);
            }
          })
          .catch((err) => onerror(String(err)));

        return [
          (data) => {
            if (sendFn) sendFn(data);
            else queued.push(data);
          },
          (code, reason) => {
            if (closeFn) closeFn(code, reason);
            else queuedClose = [code, reason];
          },
        ];
      },
    },
  };
}

function buildRuntime(wispUrl, prefixPath) {
  const cookieJar = new self.$scramjet.CookieJar();
  const epoxy = createEpoxyWrapper(wispUrl);

  const context = {
    config: self.$scramjet.defaultConfig,
    prefix: new URL(prefixPath, self.location.origin),
    cookieJar,
    interface: {
      codecEncode,
      codecDecode,
      getInjectScripts(_meta, _handler, htmlcontext, script) {
        const payload = {
          wispUrl,
          prefix: context.prefix.pathname,
          initHeaders: htmlcontext?.headers || [],
          history: htmlcontext?.history || [],
          cookies: cookieJar.dump(),
        };
        const initScriptDataUrl =
          'data:text/javascript;charset=utf-8,' +
          encodeURIComponent('globalThis.__AIR_SJ_INIT__=' + JSON.stringify(payload) + ';');

        return [
          script('/scramjet-assets/scramjet_bundled.js'),
          script('/epoxy/index.js'),
          script(initScriptDataUrl),
          script('/scramjet-bootstrap.js'),
        ];
      },
      getWorkerInjectScripts(_meta, isModule, script) {
        const payload = {
          wispUrl,
          prefix: context.prefix.pathname,
        };
        const initLine = 'globalThis.__AIR_SJ_INIT__=' + JSON.stringify(payload) + ';';
        if (isModule) {
          return (
            script('/scramjet-assets/scramjet_bundled.js') +
            '\n' +
            script('/epoxy/index.js') +
            '\n' +
            initLine +
            '\n' +
            script('/scramjet-bootstrap.js') +
            '\n'
          );
        }
        return (
          script('/scramjet-assets/scramjet_bundled.js') +
          script('/epoxy/index.js') +
          initLine +
          script('/scramjet-bootstrap.js')
        );
      },
    },
  };

  const handler = new self.$scramjet.ScramjetFetchHandler({
    transport: epoxy.transport,
    context,
    crossOriginIsolated: false,
    sendSetCookie: async (cookies) => {
      for (const entry of cookies) {
        try {
          cookieJar.setCookies(entry.cookie, entry.url);
        } catch {
          // Ignore malformed cookies
        }
      }
    },
    fetchDataUrl: (dataUrl) => fetch(dataUrl),
    fetchBlobUrl: (blobUrl) => fetch(blobUrl),
  });

  return {
    wispUrl,
    prefixPath,
    cookieJar,
    epoxy,
    context,
    handler,
  };
}

function getRuntime() {
  if (!runtime) {
    runtime = buildRuntime(activeWispUrl, activePrefix);
  }
  return runtime;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'air-scramjet-config') {
    const nextWisp = normalizeWispUrl(data.wispUrl);
    const nextPrefix = normalizePrefix(data.prefix);
    if (nextWisp !== activeWispUrl || nextPrefix !== activePrefix || !runtime) {
      activeWispUrl = nextWisp;
      activePrefix = nextPrefix;
      runtime = buildRuntime(activeWispUrl, activePrefix);
    }
    const reply = { ok: true, wispUrl: activeWispUrl, prefix: activePrefix };
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(reply);
    }
    return;
  }

  if (data.type === 'air-scramjet-ping') {
    const reply = { ok: true, wispUrl: activeWispUrl, prefix: activePrefix };
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(reply);
    }
  }
});

async function handleScramjetFetch(event) {
  const current = getRuntime();
  try {
    await current.epoxy.initPromise;

    const reqUrl = new URL(event.request.url);
    const initialHeaders = new self.$scramjet.ScramjetHeaders();
    for (const [k, v] of event.request.headers.entries()) {
      initialHeaders.set(k, v);
    }

    const method = event.request.method.toUpperCase();
    let body = null;
    if (method !== 'GET' && method !== 'HEAD') {
      const buf = await event.request.arrayBuffer();
      if (buf && buf.byteLength > 0) {
        body = buf;
      }
    }

    const rawClient = event.clientId ? await self.clients.get(event.clientId) : null;
    let rawClientUrl;
    if (rawClient && rawClient.url) {
      try {
        rawClientUrl = new URL(rawClient.url);
      } catch {
        rawClientUrl = undefined;
      }
    }

    const clientId = event.resultingClientId || event.clientId || 'air-default';

    const sjResponse = await current.handler.handleFetch({
      rawUrl: reqUrl,
      rawReferrer: event.request.referrer || null,
      rawDestination: event.request.destination,
      mode: event.request.mode,
      referrer: event.request.referrer,
      method: event.request.method,
      body,
      cache: event.request.cache,
      initialHeaders,
      rawClientUrl,
      clientId,
    });

    const nullBodyStatus = [101, 204, 205, 304].includes(sjResponse.status);
    const responseBody = nullBodyStatus ? null : sjResponse.body;

    return new Response(responseBody, {
      status: sjResponse.status,
      statusText: sjResponse.statusText || 'OK',
      headers: sjResponse.headers.toNativeHeaders(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const accept = event.request.headers.get('accept') || '';
    if (accept.includes('text/html') || event.request.destination === 'document' || event.request.destination === 'iframe') {
      const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Scramjet Proxy Error — Air</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: system-ui, -apple-system, sans-serif;
        background: linear-gradient(155deg, #0b1220, #16233a);
        color: #f1f5f9;
        padding: 24px;
      }
      .card {
        max-width: 540px;
        width: 100%;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 16px;
        padding: 26px;
      }
      h2 { margin: 0 0 8px; font-size: 18px; }
      p { margin: 0 0 12px; color: #cbd5e1; font-size: 14px; line-height: 1.5; }
      code { font-size: 12px; color: #7dd3fc; word-break: break-all; display: block; }
    </style>
  </head>
  <body>
    <div class="card">
      <h2>Scramjet + Wisp could not load this page</h2>
      <p>${message.replace(/</g, '&lt;')}</p>
      <code>Wisp endpoint: ${current.wispUrl.replace(/</g, '&lt;')}</code>
    </div>
  </body>
</html>`;
      return new Response(html, {
        status: 502,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
    return new Response(`Scramjet Wisp Error: ${message}`, {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  try {
    const reqUrl = new URL(event.request.url);
    if (reqUrl.origin === self.location.origin && reqUrl.pathname.startsWith(activePrefix)) {
      event.respondWith(handleScramjetFetch(event));
    }
  } catch {
    // Ignore malformed URLs
  }
});
