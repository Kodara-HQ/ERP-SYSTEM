import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Capture the notice emails instead of sending them.
const sent = vi.hoisted(() => [] as Array<{ to: string; subject: string; text: string; replyTo?: string }>);
vi.mock('../src/services/mail', () => ({
  mailConfigured: () => true,
  sendMail: async (message: { to: string; subject: string; text: string; replyTo?: string }) => {
    sent.push(message);
    return true;
  },
}));

import { createApp } from '../src/app';
import { pool } from '../src/database/pool';
import { execute } from '../src/database/query';
import { hashPassword } from '../src/utils/password';
import { seedWebsiteContent } from '../src/website/website.seed';

const app = createApp();
const adminEmail = 'admin@site.example.test';
const adminPassword = 'Website_Admin_Pass1';
const pdf = Buffer.from('%PDF-1.4\n%test cv\n').toString('base64');

const tables = ['website_applications', 'website_enquiries', 'website_product_images', 'website_gallery', 'website_articles',
  'website_vacancies', 'website_items', 'website_blocks', 'website_products', 'website_media', 'website_settings', 'website_admins', 'website_audit'];

async function signIn(password = adminPassword) {
  const agent = request.agent(app);
  const response = await agent.post('/api/v1/admin/auth/login').set('X-Site-Client', 'web').send({ email: adminEmail, password });
  return { agent, response };
}

beforeAll(async () => {
  await execute(pool, `TRUNCATE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
  await seedWebsiteContent();
  await execute(pool, 'INSERT INTO website_admins (email, name, password_hash) VALUES (?, ?, ?)', [adminEmail, 'Site Admin', await hashPassword(adminPassword)]);
});

afterAll(async () => {
  await pool.end();
});

describe('public website', () => {
  it('serves its content with no ERP link and no sign-in', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.body).toEqual({ status: 'ok' });

    const boot = await request(app).get('/api/v1/public/website/bootstrap');
    expect(boot.status).toBe(200);
    expect(boot.body.data.settings.legalName).toBe('BAJOGO ENTERPRISE');
    expect(JSON.stringify(boot.body)).not.toMatch(/staffLogin|5173|\/login/i);

    const products = await request(app).get('/api/v1/public/website/products');
    expect(products.status).toBe(200);
    expect(products.body.data.length).toBeGreaterThan(0);

    const sitemap = await request(app).get('/sitemap.xml');
    expect(sitemap.status).toBe(200);
    expect(sitemap.text).toContain('https://site.example.test/');
  });

  it('accepts an enquiry and tells the company inbox', async () => {
    sent.length = 0;
    const response = await request(app).post('/api/v1/public/website/enquiries').send({
      fullName: 'Ama Buyer', email: 'ama@buyer.example.test', category: 'agricultural',
      subject: 'Cashew supply', message: 'Please quote for 20 tonnes of raw cashew nuts.',
    });
    expect(response.status).toBe(201);
    const notice = sent.find((mail) => mail.to === 'inbox@site.example.test');
    expect(notice?.text).toContain('https://site.example.test/admin/enquiries');
    // The customer gets a confirmation too.
    expect(sent.some((mail) => mail.to === 'ama@buyer.example.test')).toBe(true);
  });
});

describe('website admin', () => {
  it('refuses anyone who is not signed in', async () => {
    expect((await request(app).get('/api/v1/website/blocks')).status).toBe(401);
    expect((await request(app).get('/api/v1/website/enquiries')).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/auth/me')).status).toBe(401);
  });

  it('refuses a wrong password and a sign-in without the site header', async () => {
    expect((await signIn('Wrong_Password_123')).response.status).toBe(401);
    const noHeader = await request(app).post('/api/v1/admin/auth/login').send({ email: adminEmail, password: adminPassword });
    expect(noHeader.status).toBe(403);
  });

  it('signs in with a secure cookie and blocks changes without the site header', async () => {
    const { agent, response } = await signIn();
    expect(response.status).toBe(200);
    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toMatch(/site_admin=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect((await agent.get('/api/v1/admin/auth/me')).body.data.email).toBe(adminEmail);
    const blocked = await agent.put('/api/v1/website/settings').send({ legalName: 'Changed' });
    expect(blocked.status).toBe(403);
  });

  it('publishes a vacancy, takes an application with a CV, and emails the inbox', async () => {
    const { agent } = await signIn();
    const created = await agent.post('/api/v1/website/vacancies').set('X-Site-Client', 'web').send({
      slug: 'warehouse-supervisor', title: 'Warehouse Supervisor', locationLabel: 'Tamale',
      summary: 'Runs the Tamale warehouse.', description: 'Supervise receiving, storage and dispatch of produce.',
      requirements: null, applicationsEnabled: true, metaTitle: null, metaDescription: null,
    });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    for (const action of ['submit', 'approve', 'publish']) {
      const step = await agent.post(`/api/v1/website/vacancies/${id}/transition`).set('X-Site-Client', 'web').send({ action });
      expect(step.status, action).toBe(200);
    }
    expect((await request(app).get('/api/v1/public/website/vacancies/warehouse-supervisor')).status).toBe(200);

    sent.length = 0;
    const applied = await request(app).post('/api/v1/public/website/vacancies/warehouse-supervisor/applications').send({
      fullName: 'Kofi Applicant', email: 'kofi@applicant.example.test', phone: '+233 20 000 0000',
      message: 'I have five years of warehouse experience.',
      cv: { fileName: 'kofi-cv.pdf', contentType: 'application/pdf', contentBase64: pdf },
    });
    expect(applied.status).toBe(201);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toContain('Warehouse Supervisor');
    expect(sent[0].replyTo).toBe('kofi@applicant.example.test');
    expect(sent[0].text).toContain('https://site.example.test/admin/applications');

    const list = await agent.get('/api/v1/website/applications');
    expect(list.body.data[0]).toMatchObject({ fullName: 'Kofi Applicant', hasCv: true });
    const cv = await agent.get(`/api/v1/website/applications/${list.body.data[0].id}/cv`);
    expect(cv.status).toBe(200);
    expect(cv.headers['content-type']).toContain('application/pdf');
  });

  it('signs out other browsers when the password changes', async () => {
    const first = await signIn();
    const second = await signIn();
    const newPassword = 'Changed_Admin_Pass2';
    const changed = await first.agent.post('/api/v1/admin/auth/password').set('X-Site-Client', 'web')
      .send({ currentPassword: adminPassword, newPassword });
    expect(changed.status).toBe(200);
    expect((await first.agent.get('/api/v1/admin/auth/me')).status).toBe(200);
    expect((await second.agent.get('/api/v1/admin/auth/me')).status).toBe(401);
    expect((await signIn(adminPassword)).response.status).toBe(401);
    expect((await signIn(newPassword)).response.status).toBe(200);
  });
});
