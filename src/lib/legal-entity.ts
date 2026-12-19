// Legal identity helpers (owner decision 2026-12-19). Reads src/data/legal-entity.json only.
// A value not yet validated by the owner (null) is simply omitted: it is never shown as a placeholder
// (scripts/legal-guard.mjs also blocks any placeholder in a production build).
import data from '../data/legal-entity.json';

export const LEGAL = data;
export const entityId = data.current as keyof typeof data.entities;
export const entity = data.entities[entityId];
/** " (Legal Name, address line, City)" when validated, otherwise "" */
export const identityParen = () => {
  const parts = [entity.legalName, entity.address.line].filter(Boolean) as string[];
  return parts.length ? ` (${[...parts, entity.address.city].join(', ')})` : '';
};
