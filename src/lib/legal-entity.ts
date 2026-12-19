// Legal identity helpers (owner decision 2026-12-19). Reads src/data/legal-entity.json only.
// A missing value is rendered as a visible placeholder in a draft and blocked in production by scripts/legal-guard.mjs.
import data from '../data/legal-entity.json';

export type Entity = (typeof data.entities)[keyof typeof data.entities];
export const LEGAL = data;
export const entityId = data.current as keyof typeof data.entities;
export const entity: Entity = data.entities[entityId];
const ph = (label: string) => `[${label}]`;
export const legalName = () => entity.legalName ?? ph('legal name');
export const addressLine = () => {
  const a = entity.address;
  return [a.line ?? ph('address'), a.city].join(', ');
};
export const phone = () => entity.phone ?? ph('phone');
