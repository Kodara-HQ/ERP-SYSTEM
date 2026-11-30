import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { trustedProxies } from '../src/config/proxies';

function ipApp() {
  const app = express();
  app.set('trust proxy', trustedProxies(true));
  app.get('/ip', (req, res) => { res.json({ ip: req.ip }); });
  return app;
}

describe('client IP behind Nginx and Cloudflare', () => {
  it('ignores an X-Forwarded-For value the visitor made up', async () => {
    // Visitor forged 203.0.113.7; Cloudflare added the real address 41.66.1.2; Nginx added Cloudflare's edge 172.70.1.1.
    const res = await request(ipApp()).get('/ip').set('X-Forwarded-For', '203.0.113.7, 41.66.1.2, 172.70.1.1');
    expect(res.body.ip).toBe('41.66.1.2');
  });

  it('uses the connecting address when a request skips Cloudflare', async () => {
    // Direct to the server: Nginx adds the attacker's real address after their forged value.
    const res = await request(ipApp()).get('/ip').set('X-Forwarded-For', '203.0.113.7, 198.51.100.9');
    expect(res.body.ip).toBe('198.51.100.9');
  });
});
