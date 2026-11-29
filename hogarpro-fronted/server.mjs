import http from 'node:http';
import { constants as zlibConstants, createBrotliCompress, createGzip } from 'node:zlib';

process.env.ASTRO_NODE_AUTOSTART = 'disabled';
const { handler } = await import('./dist/server/entry.mjs');

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4321);
const compressibleType = /(^text\/|javascript|json|manifest\+json|image\/svg\+xml)/i;

function applyStaticCacheHeaders(urlPath, res) {
  if (res.getHeader('cache-control')) return;
  if (urlPath.startsWith('/_astro/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (urlPath.startsWith('/assets/') || urlPath.startsWith('/icons/')) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  }
}

function appendVary(res, headerName) {
  const current = res.getHeader('vary');
  if (!current) {
    res.setHeader('Vary', headerName);
    return;
  }
  const value = Array.isArray(current) ? current.join(', ') : String(current);
  if (!value.toLowerCase().includes(headerName.toLowerCase())) {
    res.setHeader('Vary', `${value}, ${headerName}`);
  }
}

function withCompression(req, res) {
  const urlPath = (req.url || '/').split('?')[0];
  if (req.method === 'HEAD' || urlPath.startsWith('/api/')) {
    return;
  }
  const accept = String(req.headers['accept-encoding'] || '');
  const encoding = /\bbr\b/i.test(accept) ? 'br' : /\bgzip\b/i.test(accept) ? 'gzip' : '';

  const origWriteHead = res.writeHead.bind(res);
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const origFlushHeaders = res.flushHeaders.bind(res);

  let initialized = false;
  let compressor = null;
  let pendingHeadArgs = null;

  function initCompressor(statusCode, reasonOrHeaders, maybeHeaders) {
    if (initialized) return;
    initialized = true;

    let headersObj = typeof reasonOrHeaders === 'object' && reasonOrHeaders !== null ? reasonOrHeaders : maybeHeaders;
    if (headersObj) {
      for (const [k, v] of Object.entries(headersObj)) {
        if (v !== undefined) res.setHeader(k, v);
      }
    }
    const finalStatus = statusCode || res.statusCode || 200;
    res.statusCode = finalStatus;

    applyStaticCacheHeaders(urlPath, res);

    const ct = String(res.getHeader('content-type') || '');
    const alreadyEncoded = Boolean(res.getHeader('content-encoding'));
    const shouldCompress = Boolean(encoding)
      && finalStatus >= 200 && finalStatus < 300 && finalStatus !== 204
      && !alreadyEncoded
      && compressibleType.test(ct);

    if (shouldCompress) {
      res.removeHeader('content-length');
      res.setHeader('content-encoding', encoding);
      appendVary(res, 'Accept-Encoding');

      compressor = encoding === 'br'
        ? createBrotliCompress({ params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } })
        : createGzip({ level: 6 });

      compressor.on('data', (chunk) => {
        if (!res.writableEnded) origWrite(chunk);
      });
      compressor.on('drain', () => {
        if (!res.writableEnded) res.emit('drain');
      });
      compressor.on('end', () => {
        if (!res.writableEnded) origEnd();
      });
      compressor.on('error', () => {
        if (!res.writableEnded) origEnd();
      });
      res.on('close', () => compressor?.destroy());
    }

    if (typeof reasonOrHeaders === 'string') {
      origWriteHead(finalStatus, reasonOrHeaders);
    } else {
      origWriteHead(finalStatus);
    }
  }

  res.writeHead = (statusCode, reasonOrHeaders, maybeHeaders) => {
    if (!initialized) {
      pendingHeadArgs = [statusCode, reasonOrHeaders, maybeHeaders];
      initCompressor(statusCode, reasonOrHeaders, maybeHeaders);
    }
    return res;
  };

  res.flushHeaders = () => {
    if (!initialized) initCompressor(res.statusCode);
    origFlushHeaders();
  };

  res.write = (chunk, enc, cb) => {
    if (!initialized) {
      initCompressor(...(pendingHeadArgs || [res.statusCode]));
    }
    if (compressor) return compressor.write(chunk, enc, cb);
    return origWrite(chunk, enc, cb);
  };

  res.end = (chunk, enc, cb) => {
    if (typeof chunk === 'function') {
      cb = chunk;
      chunk = undefined;
      enc = undefined;
    } else if (typeof enc === 'function') {
      cb = enc;
      enc = undefined;
    }
    if (!initialized) {
      initCompressor(...(pendingHeadArgs || [res.statusCode]));
    }
    if (compressor) {
      if (cb) compressor.once('end', cb);
      return compressor.end(chunk, enc);
    }
    return origEnd(chunk, enc, cb);
  };
}

const server = http.createServer((req, res) => {
  withCompression(req, res);
  handler(req, res);
});

server.listen(port, host, () => {
  console.log(`HogarPro Frontend escuchando en http://${host}:${port} (Brotli/Gzip habilitado)`);
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
