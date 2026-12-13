import fs from 'fs';
import path from 'path';
import { env } from '../config/env';
import { HttpError } from '../utils/httpError';
import { logger } from '../utils/logger';
import { publicArticle, publicBootstrap, publicHome, publicPage, publicProduct, publicVacancy } from './website.service';

/**
 * Serves the public site's HTML page with that page's own title, description, canonical address,
 * share-preview tags and structured data already in it, so search engines and link previews
 * (WhatsApp, Facebook, LinkedIn) see the right details without running the site's JavaScript.
 * Addresses that are not pages answer 404.
 */

type Settings = Awaited<ReturnType<typeof publicBootstrap>>['settings'];
type Crumb = { name: string; path: string };

export interface PageHead {
  status: number;
  title: string;
  description: string | null;
  /** Path of this page, used for the canonical address. Null for pages that should not be indexed. */
  path: string | null;
  image: string | null;
  type: 'website' | 'article';
  noindex: boolean;
  jsonLd: object[];
  heading: string;
}

const staticPages: Record<string, { key: string; fallback: string; fallbackDescription?: string }> = {
  '/about': { key: 'about.profile', fallback: 'About Us | BAJOGO ENTERPRISE' },
  '/commodities': { key: 'commodities.page', fallback: 'Agricultural Commodities | BAJOGO ENTERPRISE', fallbackDescription: 'Agricultural commodities from BAJOGO ENTERPRISE.' },
  '/gold-buying': { key: 'gold.page', fallback: 'BAJOGO ENTERPRISE' },
  '/haulage': { key: 'haulage.page', fallback: 'BAJOGO ENTERPRISE' },
  '/gallery': { key: 'gallery.page', fallback: 'Gallery | BAJOGO ENTERPRISE', fallbackDescription: 'Photographs from BAJOGO ENTERPRISE.' },
  '/careers': { key: 'careers.page', fallback: 'Careers | BAJOGO ENTERPRISE', fallbackDescription: 'Vacancies at BAJOGO ENTERPRISE.' },
  '/contact': { key: 'contact.page', fallback: 'Contact Us | BAJOGO ENTERPRISE', fallbackDescription: 'Contact BAJOGO ENTERPRISE.' },
  '/privacy': { key: 'legal.privacy', fallback: 'BAJOGO ENTERPRISE' },
  '/terms': { key: 'legal.terms', fallback: 'BAJOGO ENTERPRISE' },
};

const abs = (value: string) => (/^https?:\/\//i.test(value) ? value : `${env.websitePublicUrl}${value.startsWith('/') ? '' : '/'}${value}`);

function firstPhone(phone: string | null): string | null {
  const first = (phone ?? '').split(/[/,;]/).map((part) => part.trim()).find(Boolean);
  return first ?? null;
}

function organization(settings: Settings): object {
  const address = settings.addressLine || settings.city || settings.country
    ? {
        '@type': 'PostalAddress',
        ...(settings.addressLine ? { streetAddress: settings.addressLine } : {}),
        ...(settings.city ? { addressLocality: settings.city } : {}),
        ...(settings.country ? { addressCountry: settings.country } : {}),
      }
    : undefined;
  const sameAs = [settings.facebookUrl, settings.twitterUrl, settings.linkedinUrl, settings.instagramUrl].filter((url): url is string => Boolean(url && /^https:\/\//i.test(url)));
  const phone = firstPhone(settings.phone);
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${env.websitePublicUrl}/#organization`,
    name: settings.tradingName,
    legalName: settings.legalName,
    url: `${env.websitePublicUrl}/`,
    logo: abs('/brand/bajogo-mark.png'),
    ...(settings.email ? { email: settings.email } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(address ? { address } : {}),
    ...(sameAs.length ? { sameAs } : {}),
  };
}

function breadcrumbs(items: Crumb[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: abs(item.path) })),
  };
}

function isoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
}

function notFoundHead(): PageHead {
  return { status: 404, title: 'Page not found | BAJOGO ENTERPRISE', description: null, path: null, image: null, type: 'website', noindex: true, jsonLd: [], heading: 'Page not found' };
}

const isNotFound = (error: unknown) => error instanceof HttpError && error.status === 404;

/** Works out the head of the page at this path. Unknown paths and unpublished content give a 404. */
export async function pageHead(pathname: string): Promise<PageHead> {
  const { settings } = await publicBootstrap();
  const base = { status: 200, image: null as string | null, type: 'website' as const, noindex: false, jsonLd: [] as object[] };

  if (pathname === '/') {
    const home = await publicHome();
    return {
      ...base,
      title: settings.seoTitle,
      description: home.hero?.metaDescription ?? settings.seoDescription,
      path: '/',
      image: home.hero?.image?.url ?? null,
      heading: home.hero?.title ?? settings.tradingName,
      jsonLd: [
        organization(settings),
        { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${env.websitePublicUrl}/#website`, name: settings.tradingName, url: `${env.websitePublicUrl}/`, publisher: { '@id': `${env.websitePublicUrl}/#organization` } },
      ],
    };
  }

  if (pathname === '/news') {
    return { ...base, title: 'News and Updates | BAJOGO ENTERPRISE', description: 'Published news from BAJOGO ENTERPRISE.', path: '/news', heading: 'News and Updates' };
  }

  const fixed = staticPages[pathname];
  if (fixed) {
    try {
      const page = await publicPage(fixed.key);
      const block = page.block;
      const head: PageHead = {
        ...base,
        title: block.metaTitle ?? fixed.fallback,
        description: block.metaDescription ?? fixed.fallbackDescription ?? null,
        path: pathname,
        image: block.image?.url ?? null,
        heading: block.title,
      };
      if (pathname === '/contact' || pathname === '/about') head.jsonLd.push(organization(settings));
      return head;
    } catch (error) {
      if (isNotFound(error)) return notFoundHead();
      throw error;
    }
  }

  const detail = pathname.match(/^\/(commodities|news|careers)\/([a-z0-9-]+)$/);
  if (detail) {
    const [, section, slug] = detail as unknown as [string, string, string];
    try {
      if (section === 'commodities') {
        const product = await publicProduct(slug);
        return {
          ...base,
          title: product.metaTitle || product.name,
          description: product.metaDescription || product.summary,
          path: pathname,
          image: product.image?.url ?? null,
          heading: product.name,
          jsonLd: [breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Agricultural Commodities', path: '/commodities' }, { name: product.name, path: pathname }])],
        };
      }
      if (section === 'news') {
        const article = await publicArticle(slug);
        const published = isoDate(article.publishedOn);
        return {
          ...base,
          type: 'article',
          title: `${article.metaTitle || article.title} | BAJOGO ENTERPRISE`,
          description: article.metaDescription || article.summary,
          path: pathname,
          image: article.image?.url ?? null,
          heading: article.title,
          jsonLd: [
            {
              '@context': 'https://schema.org',
              '@type': 'NewsArticle',
              headline: article.title.slice(0, 110),
              description: article.summary,
              mainEntityOfPage: abs(pathname),
              ...(article.image ? { image: [abs(article.image.url)] } : {}),
              ...(published ? { datePublished: published } : {}),
              author: { '@type': 'Organization', name: settings.tradingName, url: `${env.websitePublicUrl}/` },
              publisher: { '@type': 'Organization', name: settings.tradingName, logo: { '@type': 'ImageObject', url: abs('/brand/bajogo-mark.png') } },
            },
            breadcrumbs([{ name: 'Home', path: '/' }, { name: 'News and Updates', path: '/news' }, { name: article.title, path: pathname }]),
          ],
        };
      }
      const job = await publicVacancy(slug);
      return {
        ...base,
        title: `${job.metaTitle || job.title} | Careers`,
        description: job.metaDescription || job.summary,
        path: pathname,
        heading: job.title,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'JobPosting',
            title: job.title,
            description: [job.summary, job.description, job.requirements].filter(Boolean).join('\n\n'),
            ...(isoDate(job.publishedAt) ? { datePosted: isoDate(job.publishedAt) } : {}),
            hiringOrganization: { '@type': 'Organization', name: settings.tradingName, sameAs: `${env.websitePublicUrl}/`, logo: abs('/brand/bajogo-mark.png') },
            jobLocation: {
              '@type': 'Place',
              address: {
                '@type': 'PostalAddress',
                addressLocality: job.locationLabel || settings.city || undefined,
                addressCountry: settings.country || 'GH',
              },
            },
          },
          breadcrumbs([{ name: 'Home', path: '/' }, { name: 'Careers', path: '/careers' }, { name: job.title, path: pathname }]),
        ],
      };
    } catch (error) {
      if (isNotFound(error)) return notFoundHead();
      throw error;
    }
  }

  return notFoundHead();
}

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** JSON inside <script> must not be able to close the tag. */
const safeJson = (value: object) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

export function renderHead(template: string, head: PageHead): string {
  const title = escapeHtml(head.title);
  const tags: string[] = [];
  const canonical = head.path ? abs(head.path) : null;
  if (canonical) tags.push(`<link rel="canonical" href="${escapeHtml(canonical)}" />`);
  if (head.noindex) tags.push('<meta name="robots" content="noindex" />');
  tags.push(`<meta property="og:site_name" content="BAJOGO ENTERPRISE" />`);
  tags.push(`<meta property="og:type" content="${head.type}" />`);
  tags.push(`<meta property="og:title" content="${title}" />`);
  if (head.description) tags.push(`<meta property="og:description" content="${escapeHtml(head.description)}" />`);
  if (canonical) tags.push(`<meta property="og:url" content="${escapeHtml(canonical)}" />`);
  const image = abs(head.image ?? '/brand/bajogo-mark.png');
  tags.push(`<meta property="og:image" content="${escapeHtml(image)}" />`);
  tags.push(`<meta name="twitter:card" content="${head.image ? 'summary_large_image' : 'summary'}" />`);
  for (const item of head.jsonLd) tags.push(`<script type="application/ld+json">${safeJson(item)}</script>`);

  let html = template.replace(/<title>[^<]*<\/title>/i, `<title>${title}</title>`);
  html = html.replace(/\s*<meta name="description"[^>]*>/i, '');
  if (head.description) tags.unshift(`<meta name="description" content="${escapeHtml(head.description)}" />`);
  html = html.replace(/<\/head>/i, `    ${tags.join('\n    ')}\n  </head>`);

  // For crawlers that do not run JavaScript: the page's heading, summary and the main links.
  const links: Array<[string, string]> = [['/', 'Home'], ['/about', 'About Us'], ['/commodities', 'Agricultural Commodities'], ['/gold-buying', 'Gold Buying'], ['/haulage', 'Haulage & Logistics'], ['/news', 'News & Updates'], ['/gallery', 'Gallery'], ['/careers', 'Careers'], ['/contact', 'Contact Us']];
  const fallback = `<noscript><h1>${escapeHtml(head.heading)}</h1>${head.description ? `<p>${escapeHtml(head.description)}</p>` : ''}<nav>${links.map(([href, label]) => `<a href="${href}">${escapeHtml(label)}</a>`).join(' ')}</nav></noscript>`;
  return html.replace(/<div id="root"><\/div>/i, `<div id="root"></div>\n    ${fallback}`);
}

/** The built site's index.html, re-read when a deploy replaces it. */
const distDir = process.env.WEBSITE_DIST_DIR ? path.resolve(process.env.WEBSITE_DIST_DIR) : path.resolve(__dirname, '../../../dist');
let cached: { mtimeMs: number; html: string } | null = null;

export function siteTemplate(): string | null {
  const file = path.join(distDir, 'index.html');
  try {
    const { mtimeMs } = fs.statSync(file);
    if (!cached || cached.mtimeMs !== mtimeMs) cached = { mtimeMs, html: fs.readFileSync(file, 'utf8') };
    return cached.html;
  } catch {
    return null;
  }
}

/** The page response: the HTML with its head, and the status code. Falls back to the plain page if the database fails. */
export async function renderSitePage(pathname: string): Promise<{ status: number; html: string } | null> {
  const template = siteTemplate();
  if (!template) return null;
  try {
    const head = await pageHead(pathname);
    return { status: head.status, html: renderHead(template, head) };
  } catch (error) {
    logger.error('Could not prepare the page head; serving the plain page.', { path: pathname, error: (error as Error).message });
    return { status: 200, html: template };
  }
}
