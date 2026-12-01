// GEO / structured data (audit 2026-12-01, GEO-004, GEO-012, SEO-009): ONE business entity for the whole site.
// Every value comes from src/data/site.ts (validated facts). No Review / AggregateRating, no invented data,
// no founder name (owner decision pending), no opening hours (not validated).
import { SITE } from '../data/site';
import { media } from './media';
import entity from '../data/entity.json';

const abs = (p: string | undefined | null) => (p ? `${SITE.url}${p}` : undefined);
const largest = (path: string) => { const m = media(path); return m ? abs(m.at(99999)) : undefined; };


/** The business entity — literal JSON shared with the verifier mirror (scripts/seo_fixes.py). */
export const businessLd = () => entity.business;
export const websiteLd = () => entity.website;
/** Same serialization as JSON.stringify — used to replace the original LocalBusiness / WebSite blocks (seo-fixes.ts, integration). */
export const entityScript = (node: 'business' | 'website') => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...entity[node] })}</script>`;

/** Breadcrumb Home > page */
export function breadcrumbLd(path: string, name: string) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Cabo Fishing', item: `${SITE.url}/` },
      { '@type': 'ListItem', position: 2, name, item: `${SITE.url}${path}` },
    ],
  };
}

/** WebPage node of a new page, tied to the business and the website. */
export function webPageLd(o: { path: string; type?: string; name: string; description: string; image?: string; extra?: Record<string, unknown> }) {
  return {
    '@type': o.type ?? 'WebPage',
    '@id': `${SITE.url}${o.path}#webpage`,
    url: `${SITE.url}${o.path}`,
    name: o.name,
    description: o.description,
    inLanguage: 'en-US',
    isPartOf: { '@id': SITE.websiteId },
    about: { '@id': SITE.id },
    publisher: { '@id': SITE.id },
    ...(o.image ? { primaryImageOfPage: largest(o.image) } : {}),
    ...(o.extra ?? {}),
  };
}

/** Full @graph for a page: business + website + page nodes. */
export const graph = (...nodes: object[]) => JSON.stringify({ '@context': 'https://schema.org', '@graph': [businessLd(), websiteLd(), ...nodes] });

const strip = (h: string) =>
  h.replace(/<li[^>]*>/g, ' • ').replace(/<\/(p|li|h\d)>/g, ' ').replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/**
 * FAQPage built from the VISIBLE FAQ text at build time (H4 = question, everything up to the next H3/H4 = answer),
 * so the structured data can never drift from what the page shows.
 */
export function faqPageLd(html: string, path: string) {
  const items: { q: string; a: string }[] = [];
  const re = /<h4[^>]*>([\s\S]*?)<\/h4>([\s\S]*?)(?=<h[1-4][\s>]|$)/g;
  for (const m of html.matchAll(re)) {
    const q = strip(m[1]); const a = strip(m[2]);
    if (q && a) items.push({ q, a });
  }
  return {
    '@type': 'FAQPage',
    '@id': `${SITE.url}${path}#faq`,
    url: `${SITE.url}${path}`,
    isPartOf: { '@id': SITE.websiteId },
    publisher: { '@id': SITE.id },
    mainEntity: items.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
}
