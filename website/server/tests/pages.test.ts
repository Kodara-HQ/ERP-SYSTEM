import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { pool } from '../src/database/pool';
import { execute, queryOne } from '../src/database/query';
import type { RowDataPacket } from '../src/database/rows';
import { seedWebsiteContent } from '../src/website/website.seed';

const app = createApp();
const origin = 'https://site.example.test';
const tables = ['website_applications', 'website_enquiries', 'website_product_images', 'website_gallery', 'website_articles',
  'website_vacancies', 'website_items', 'website_blocks', 'website_products', 'website_media', 'website_settings'];

function ldBlocks(html: string): Array<Record<string, unknown>> {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]!));
}

let articleSlug = '';

beforeAll(async () => {
  await execute(pool, `TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
  await seedWebsiteContent();
  const article = await queryOne<RowDataPacket>(pool, `SELECT slug FROM website_articles WHERE status = 'published' LIMIT 1`);
  articleSlug = String(article?.slug);
});

afterAll(async () => {
  await pool.end();
});

describe('pages sent to search engines', () => {
  it('gives the home page its own head, organisation data and a fallback for crawlers without JavaScript', async () => {
    const response = await request(app).get('/');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    const html = response.text;
    expect(html).toContain(`<link rel="canonical" href="${origin}/" />`);
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/site\.example\.test\/[^"]+" \/>/);
    expect(html).toContain('<meta name="twitter:card"');
    expect(html.match(/<meta name="description"/g)).toHaveLength(1);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<noscript><h1>');
    const types = ldBlocks(html).map((item) => item['@type']);
    expect(types).toEqual(['Organization', 'WebSite']);
    expect(ldBlocks(html)[0]).toMatchObject({ name: 'BAJOGO ENTERPRISE', url: `${origin}/` });
  });

  it('gives a commodity page its title, canonical address and breadcrumbs', async () => {
    const response = await request(app).get('/commodities/cashew-nuts');
    expect(response.status).toBe(200);
    expect(response.text).toContain(`<link rel="canonical" href="${origin}/commodities/cashew-nuts" />`);
    expect(response.text).toMatch(/<title>[^<]*Cashew[^<]*<\/title>/i);
    const crumbs = ldBlocks(response.text).find((item) => item['@type'] === 'BreadcrumbList') as { itemListElement: Array<{ item: string }> };
    expect(crumbs.itemListElement.map((entry) => entry.item)).toEqual([`${origin}/`, `${origin}/commodities`, `${origin}/commodities/cashew-nuts`]);
  });

  it('marks a news post as an article', async () => {
    const response = await request(app).get(`/news/${articleSlug}`);
    expect(response.status).toBe(200);
    expect(response.text).toContain('<meta property="og:type" content="article" />');
    const article = ldBlocks(response.text).find((item) => item['@type'] === 'NewsArticle');
    expect(article).toMatchObject({ mainEntityOfPage: `${origin}/news/${articleSlug}` });
  });

  it('answers 404, not found and noindex, for addresses that are not pages', async () => {
    for (const path of ['/nonexistent-page', '/commodities/not-a-commodity', '/news/nope', '/careers/nope', '/products']) {
      const response = await request(app).get(path);
      expect(response.status, path).toBe(404);
      expect(response.text).toContain('<meta name="robots" content="noindex" />');
      expect(response.text).not.toContain('rel="canonical"');
    }
  });

  it('redirects an address with a trailing slash to the one without', async () => {
    const response = await request(app).get('/about/?ref=x');
    expect(response.status).toBe(301);
    expect(response.headers.location).toBe('/about?ref=x');
  });

  it('keeps text inside the head safe from markup', async () => {
    await execute(pool, `UPDATE website_products SET meta_title = ? WHERE slug = 'cashew-nuts'`, ['Cashew </title><script>alert(1)</script>']);
    const response = await request(app).get('/commodities/cashew-nuts');
    expect(response.text).not.toContain('<script>alert(1)</script>');
    expect(response.text).toContain('Cashew &lt;/title&gt;&lt;script&gt;');
    for (const item of ldBlocks(response.text)) expect(item).toBeTruthy();
  });

  it('lists each page with the date it last changed', async () => {
    const response = await request(app).get('/sitemap.xml');
    const entries = response.text.match(/<url>.*<\/url>/g) ?? [];
    expect(entries.length).toBeGreaterThan(10);
    for (const entry of entries) expect(entry).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
    const robots = await request(app).get('/robots.txt');
    expect(robots.text).toContain('Disallow: /admin');
    expect(robots.text).not.toContain('Disallow: /api');
  });
});
