const assert = require('assert');
const { once } = require('events');
const http = require('http');
const nginx = require('..');

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

describe('proxy', function() {
  it('initializes middleware with a target', function() {
    const middleware = nginx({
      target: 'http://127.0.0.1',
      logLevel: 'silent'
    });
    assert.strictEqual(typeof middleware, 'function');
  });

  it('forwards the path and query and returns the upstream status and body', async function() {
    const upstream = http.createServer((req, res) => {
      res.writeHead(201);
      res.end(req.method + ' ' + req.url);
    });
    const proxy = http.createServer();
    try {
      const target = await listen(upstream);
      const middleware = nginx({ context: '/api', target, logLevel: 'silent' });
      proxy.on('request', (req, res) => {
        middleware({ req, res, request: {}, response: {} }, () => {
          res.writeHead(404);
          res.end();
        }).catch(err => res.destroy(err));
      });
      const url = await listen(proxy);
      const request = http.get(url + '/api/items?id=42', { agent: false });
      request.setTimeout(1500, () =>
        request.destroy(new Error('Proxy timed out'))
      );
      const [response] = await once(request, 'response');
      let body = '';
      for await (const chunk of response) body += chunk;
      assert.strictEqual(response.statusCode, 201);
      assert.strictEqual(body, 'GET /api/items?id=42');
    } finally {
      proxy.close();
      upstream.close();
    }
  });
});
