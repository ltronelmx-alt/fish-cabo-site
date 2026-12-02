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
export function faqPageLd(html: string, path: string, opts: { questionsOnly?: boolean } = {}) {
  const items: { q: string; a: string }[] = [];
  const re = /<h4[^>]*>([\s\S]*?)<\/h4>([\s\S]*?)(?=<h[1-4][\s>]|$)/g;
  for (const m of html.matchAll(re)) {
    const q = strip(m[1]); const a = strip(m[2].replace(/<p><em>Last (?:reviewed|updated):[\s\S]*?<\/p>/, ''));
    if (opts.questionsOnly && !q.endsWith('?')) continue; // pages that mix labels and questions: only real questions
    if (q && a) items.push({ q, a });
  }
  // GEO (round 2): the visible "Last reviewed/updated: <time datetime>" line, when the page has one, becomes dateModified
  const reviewed = html.match(/Last (?:reviewed|updated):\s*<time datetime="(\d{4}-\d{2}-\d{2})"/)?.[1];
  return {
    '@type': 'FAQPage',
    '@id': `${SITE.url}${path}#faq`,
    url: `${SITE.url}${path}`,
    isPartOf: { '@id': SITE.websiteId },
    publisher: { '@id': SITE.id },
    ...(reviewed ? { dateModified: reviewed } : {}),
    mainEntity: items.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
}

/**
 * Service node: the private charter offer (GEO round 2). Only validated, already-public facts: private 6- or 8-hour charters
 * from Puerto Los Cabos Marina, public lead prices "From $350" (6 h) and "From $600" (8 h) expressed as minimum prices
 * (never an exact price), booking on /book-now. No rating, no review, no availability claim.
 */
export function serviceLd(path: string) {
  const from = (name: string, min: number) => ({
    '@type': 'Offer', name, url: `${SITE.url}/book-now`, priceCurrency: 'USD',
    priceSpecification: { '@type': 'PriceSpecification', minPrice: min, priceCurrency: 'USD' },
  });
  return {
    '@type': 'Service',
    '@id': `${SITE.url}${path}#service`,
    name: 'Private sportfishing charters from Puerto Los Cabos Marina',
    serviceType: 'Private sportfishing charter',
    description: 'Private 6-hour or 8-hour sportfishing charters departing from Puerto Los Cabos Marina in San José del Cabo, Mexico. The boat is reserved for your group only.',
    provider: { '@id': SITE.id },
    areaServed: [{ '@type': 'City', name: 'San José del Cabo' }, { '@type': 'City', name: 'Cabo San Lucas' }],
    offers: [from('Private 6-hour fishing charter', 350), from('Private 8-hour fishing charter', 600)],
  };
}

/** HowTo node built from visible numbered steps (name + text). Used only where the same steps are shown on the page. */
export function howToLd(path: string, name: string, steps: { name: string; text: string }[]) {
  return {
    '@type': 'HowTo',
    '@id': `${SITE.url}${path}#howto`,
    name,
    step: steps.map((x, i) => ({ '@type': 'HowToStep', position: i + 1, name: x.name, text: strip(x.text) })),
  };
}

/** Plain text of an HTML fragment (for structured data that must mirror visible text). */
export const plain = strip;
