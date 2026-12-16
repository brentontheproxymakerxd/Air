(function () {
  var g = globalThis;
  if (!g.$scramjet) return;
  if (g.$scramjet.SCRAMJETCLIENT && g.$scramjet.SCRAMJETCLIENT in g) return;

  var initData = g.__AIR_SJ_INIT__ || {};
  try {
    delete g.__AIR_SJ_INIT__;
  } catch (_) {}

  var prefixPath = typeof initData.prefix === 'string' && initData.prefix ? initData.prefix : '/scramjet/';
  if (!prefixPath.startsWith('/')) prefixPath = '/' + prefixPath;
  if (!prefixPath.endsWith('/')) prefixPath += '/';

  var wispUrl =
    typeof initData.wispUrl === 'string' && initData.wispUrl
      ? initData.wispUrl
      : (g.location.protocol === 'https:' ? 'wss://' : 'ws://') + g.location.host + '/wisp/';
  if (!wispUrl.endsWith('/')) wispUrl += '/';

  function codecEncode(input) {
    if (!input) return '';
    return encodeURIComponent(input);
  }

  function codecDecode(input) {
    if (!input) return '';
    try {
      return decodeURIComponent(input);
    } catch (_) {
      return input;
    }
  }

  function buildEpoxyTransport(targetGlobal) {
    var EpoxyNs = targetGlobal.EpoxyTransport || g.EpoxyTransport;
    var EpoxyCtor = EpoxyNs && (EpoxyNs.default || EpoxyNs);
    if (!EpoxyCtor) {
      return {
        ready: false,
        init: function () {
          return Promise.reject(new Error('EpoxyTransport unavailable'));
        },
        request: function () {
          return Promise.reject(new Error('EpoxyTransport unavailable'));
        },
        connect: function (_url, _p, _h, _o, _m, _c, onerror) {
          onerror('EpoxyTransport unavailable');
          return [function () {}, function () {}];
        },
      };
    }

    var rawTransport = new EpoxyCtor({
      wisp: wispUrl,
      wisp_v2: true,
    });
    var initPromise = rawTransport.init();

    return {
      get ready() {
        return rawTransport.ready;
      },
      init: function () {
        return initPromise;
      },
      request: async function (remote, method, body, headers, signal) {
        if (!rawTransport.ready) {
          await initPromise;
        }
        return rawTransport.request(remote, method, body, headers, signal);
      },
      connect: function (url, protocols, requestHeaders, onopen, onmessage, onclose, onerror) {
        if (rawTransport.ready) {
          return rawTransport.connect(url, protocols, requestHeaders, onopen, onmessage, onclose, onerror);
        }
        var sendFn = null;
        var closeFn = null;
        var pending = [];
        var pendingClose = null;

        initPromise
          .then(function () {
            var pair = rawTransport.connect(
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
            while (pending.length > 0) sendFn(pending.shift());
            if (pendingClose) closeFn(pendingClose[0], pendingClose[1]);
          })
          .catch(function (err) {
            onerror(String(err));
          });

        return [
          function (data) {
            if (sendFn) sendFn(data);
            else pending.push(data);
          },
          function (code, reason) {
            if (closeFn) closeFn(code, reason);
            else pendingClose = [code, reason];
          },
        ];
      },
    };
  }

  function initClient(targetGlobal, initOpts) {
    var sj = targetGlobal.$scramjet || g.$scramjet;
    if (!sj) return null;
    if (sj.SCRAMJETCLIENT in targetGlobal) {
      return targetGlobal[sj.SCRAMJETCLIENT];
    }

    var jar = new sj.CookieJar();
    if (initOpts.cookies) {
      try {
        jar.load(initOpts.cookies);
      } catch (_) {}
    }

    var context = {
      config: sj.defaultConfig,
      prefix: new URL(prefixPath, targetGlobal.location.origin),
      cookieJar: jar,
      interface: {
        codecEncode: codecEncode,
        codecDecode: codecDecode,
        getInjectScripts: function () {
          return [];
        },
        getWorkerInjectScripts: function () {
          return '';
        },
      },
    };

    var transport = buildEpoxyTransport(targetGlobal);
    var client = new sj.ScramjetClient(targetGlobal, {
      context: context,
      transport: transport,
      initHeaders: initOpts.initHeaders || [],
      history: initOpts.history || [],
      sendSetCookie: async function (cookies) {
        for (var i = 0; i < cookies.length; i += 1) {
          try {
            jar.setCookies(cookies[i].cookie, cookies[i].url);
          } catch (_) {}
        }
      },
      hookSubcontext: function (subSelf) {
        return initClient(subSelf, {
          initHeaders: initOpts.initHeaders || [],
          history: initOpts.history || [],
          cookies: jar.dump(),
        });
      },
    });

    client.hook();
    return client;
  }

  var client = initClient(g, initData);

  if (typeof window !== 'undefined' && client) {
    var notifyParent = function () {
      try {
        if (window.parent && window.parent !== window && client.url) {
          window.parent.postMessage({ type: 'air-proxy-navigate', url: client.url.href }, '*');
        }
      } catch (_) {}
    };
    notifyParent();
    window.addEventListener('popstate', notifyParent);
    window.addEventListener('hashchange', notifyParent);
    window.addEventListener('DOMContentLoaded', notifyParent);
  }
})();
