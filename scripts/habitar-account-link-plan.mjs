// Offline reconciliation only. Never authenticates, links, syncs privileges, or writes databases.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const idValid = (id, kind) => kind === 'wordpress'
  ? typeof id === 'string' && /^[1-9]\d*$/.test(id)
  : typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
const add = (map, key, value) => map.set(key, [...(map.get(key) || []), value]);

function validateList(items, kind) {
  if (!Array.isArray(items)) throw new Error('Inventário incompleto: ' + kind);
  const byId = new Map(), byEmail = new Map();
  for (const item of items) {
    if (!item || !idValid(item.id, kind) || byId.has(item.id)) {
      throw new Error('Identificador ausente, inválido ou duplicado: ' + kind);
    }
    // Never infer permissions from missing metadata. Unknown/incomplete entries fail closed.
    for (const field of kind === 'wordpress'
      ? ['memberOnly', 'privileged', 'enabled']
      : ['confirmed', 'active', 'privileged']) {
      if (typeof item[field] !== 'boolean') throw new Error('Permissão desconhecida: ' + kind + '.' + field);
    }
    const record = { ...item, normalizedEmail: normalize(item.email) };
    byId.set(record.id, record);
    if (validEmail(record.normalizedEmail)) add(byEmail, record.normalizedEmail, record);
  }
  return { byId, byEmail };
}

function eligibility(wp, app) {
  if (wp?.privileged || app?.privileged) return 'administrative_review';
  if ((wp && !wp.memberOnly) || (wp && !wp.enabled) || (app && (!app.confirmed || !app.active))) {
    return 'blocked_or_unverified';
  }
  return null;
}

/**
 * The input must be a fresh, complete inventory of both systems, including nonmembers
 * and administrators and all existing mappings. Keep it private, outside the repository.
 * Returns only aggregate metrics by default; optional details contain IDs but not e-mail.
 * No output is an authorization or proof of ownership.
 */
export function planAccountLinks(input, { includePrivateIds = false } = {}) {
  if (!input || input.inventoryComplete !== true || !Array.isArray(input.existingLinks)) {
    throw new Error('Inventários completos e confirmação de integridade são obrigatórios.');
  }
  const wp = validateList(input.wordpress, 'wordpress');
  const app = validateList(input.app, 'app');
  const previousWp = new Map(), previousApp = new Map();
  for (const link of input.existingLinks) {
    if (!link || !idValid(link.wpId, 'wordpress') || !idValid(link.appId, 'app')
      || !['verified', 'pending', 'revoked'].includes(link.state)) {
      throw new Error('Vínculo anterior inválido.');
    }
    add(previousWp, link.wpId, link);
    add(previousApp, link.appId, link);
  }

  const rows = [], coveredWp = new Set(), coveredApp = new Set();
  const record = (status, wpIds = [], appIds = []) => {
    rows.push({ status, wpIds, appIds });
    wpIds.forEach(id => coveredWp.add(id));
    appIds.forEach(id => coveredApp.add(id));
  };

  // Existing associations always take precedence over email suggestions, even revoked.
  for (const link of input.existingLinks) {
    const w = wp.byId.get(link.wpId), a = app.byId.get(link.appId);
    const conflict = previousWp.get(link.wpId).length !== 1 || previousApp.get(link.appId).length !== 1;
    const sameEmail = w && a && validEmail(w.normalizedEmail) && w.normalizedEmail === a.normalizedEmail;
    const emailUnique = sameEmail && wp.byEmail.get(w.normalizedEmail)?.length === 1
      && app.byEmail.get(a.normalizedEmail)?.length === 1;
    record(conflict || !w || !a ? 'existing_link_conflict'
      : eligibility(w, a) || (!emailUnique ? 'existing_link_review'
      : link.state === 'verified' ? 'existing_link_revalidate'
      : 'existing_link_review'), [link.wpId], [link.appId]);
  }

  for (const email of new Set([...wp.byEmail.keys(), ...app.byEmail.keys()])) {
    const allW = wp.byEmail.get(email) || [], allA = app.byEmail.get(email) || [];
    const w = allW.filter(r => !coveredWp.has(r.id)), a = allA.filter(r => !coveredApp.has(r.id));
    const wid = w.map(r => r.id), aid = a.map(r => r.id);
    if (!w.length && !a.length) continue;
    if (allW.length > 1 || allA.length > 1 || allW.length !== w.length || allA.length !== a.length) {
      record('identity_conflict', wid, aid);
    } else {
      record(eligibility(w[0], a[0]) || (w.length && a.length ? 'dual_proof_required'
        : w.length ? 'wordpress_only_review' : 'app_only_review'), wid, aid);
    }
  }

  for (const row of wp.byId.values()) if (!coveredWp.has(row.id))
    record(eligibility(row, null) || 'invalid_email_review', [row.id], []);
  for (const row of app.byId.values()) if (!coveredApp.has(row.id))
    record(eligibility(null, row) || 'invalid_email_review', [], [row.id]);

  const statuses = {};
  for (const row of rows) statuses[row.status] = (statuses[row.status] || 0) + 1;
  const report = {
    mode: 'dry-run', authorizedWrites: 0, authorizedLinks: 0,
    inventory: { wordpress: wp.byId.size, app: app.byId.size, existingLinks: input.existingLinks.length },
    statuses,
  };
  if (includePrivateIds) report.privateReview = rows;
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2] || process.argv.length > 3) throw new Error('Uso: node scripts/habitar-account-link-plan.mjs /caminho/privado/inventario.json');
    const input = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    console.log(JSON.stringify(planAccountLinks(input), null, 2));
  } catch (error) {
    // JSON parser exceptions can include part of the private input. Do not echo them.
    console.error(error instanceof SyntaxError ? 'Inventário JSON inválido.' : error.message?.startsWith('ENOENT') ? 'Arquivo de inventário indisponível.' : 'Simulação encerrada: inventário ou metadados inválidos.');
    process.exitCode = 1;
  }
}
