import test from 'node:test';
import assert from 'node:assert/strict';
import { planAccountLinks } from './habitar-account-link-plan.mjs';

const w = (id = '1', email = 'member@example.test', extra = {}) => ({ id, email, memberOnly: true, enabled: true, privileged: false, ...extra });
const a = (n = 1, email = 'member@example.test', extra = {}) => ({ id: '00000000-0000-4000-8000-' + String(n).padStart(12, '0'), email, confirmed: true, active: true, privileged: false, ...extra });
const run = (wordpress = [], app = [], existingLinks = []) => planAccountLinks({ inventoryComplete: true, wordpress, app, existingLinks });
const link = (wpId = '1', appId = a().id, state = 'verified') => ({ wpId, appId, state });

test('e-mail coincidente apenas exige prova dupla, não vincula', () => {
  const r = run([w('1', ' Member@Example.test ')], [a()]);
  assert.deepEqual(r.statuses, { dual_proof_required: 1 });
  assert.equal(r.authorizedWrites, 0);
  assert.equal(r.authorizedLinks, 0);
  assert.ok(!JSON.stringify(r).includes('member@'));
});
test('duplicidade em qualquer origem bloqueia o grupo', () => {
  assert.deepEqual(run([w(), w('2')], [a()]).statuses, { identity_conflict: 1 });
  assert.deepEqual(run([w()], [a(), a(2)]).statuses, { identity_conflict: 1 });
});
test('administrador nunca é candidato automático', () => {
  assert.deepEqual(run([w()], [a(1, undefined, { privileged: true })]).statuses, { administrative_review: 1 });
  assert.deepEqual(run([w('1', undefined, { privileged: true })], [a()]).statuses, { administrative_review: 1 });
});
test('não associa conta inativa, não confirmada ou membro bloqueado', () => {
  for (const extra of [{ active: false }, { confirmed: false }])
    assert.deepEqual(run([w()], [a(1, undefined, extra)]).statuses, { blocked_or_unverified: 1 });
  assert.deepEqual(run([w('1', undefined, { enabled: false })], [a()]).statuses, { blocked_or_unverified: 1 });
  assert.deepEqual(run([w('1', undefined, { memberOnly: false })], [a()]).statuses, { blocked_or_unverified: 1 });
});
test('contas exclusivas são preservadas, nunca criadas ou excluídas', () => {
  assert.deepEqual(run([w()], [a(1, 'other@example.test')]).statuses, { wordpress_only_review: 1, app_only_review: 1 });
});
test('não colapsa alias com + ou pontos', () => {
  assert.deepEqual(run([w()], [a(1, 'member+x@example.test')]).statuses, { wordpress_only_review: 1, app_only_review: 1 });
});
test('vínculo anterior revalidado, não substituído', () => {
  assert.deepEqual(run([w()], [a()], [link()]).statuses, { existing_link_revalidate: 1 });
  assert.deepEqual(run([w()], [a()], [link('1', a().id, 'revoked')]).statuses, { existing_link_review: 1 });
});
test('vínculo existente não é reutilizado para outra conta', () => {
  assert.deepEqual(run([w(), w('2')], [a()], [link()]).statuses, { existing_link_review: 1, identity_conflict: 1 });
  assert.deepEqual(run([w()], [a(), a(2)], [link(), link('1', a(2).id)]).statuses, { existing_link_conflict: 2 });
});
test('referência órfã exige revisão, sem excluir cadastro', () => {
  assert.deepEqual(run([], [a()], [link()]).statuses, { existing_link_conflict: 1 });
});
test('identidade inválida e inventário incompleto bloqueiam', () => {
  assert.deepEqual(run([w('1','')], [a(1,'not-email')]).statuses, { invalid_email_review: 2 });
  assert.throws(() => run([w(), w()], [a()]));
  assert.throws(() => run([w('1', undefined, { privileged: undefined })], [a()]));
  assert.throws(() => planAccountLinks({ wordpress: [w()], app: [a()], existingLinks: [] }));
});
test('simulação idempotente e sem mutação', () => {
  const input = { inventoryComplete: true, wordpress: [w()], app: [a()], existingLinks: [] };
  const before = JSON.stringify(input);
  assert.deepEqual(planAccountLinks(input), planAccountLinks(input));
  assert.equal(JSON.stringify(input), before);
});
test('relatório detalhado opcional não inclui e-mail, senha, privilégio ou token', () => {
  const input = { inventoryComplete:true, wordpress:[w()], app:[a()], existingLinks:[] };
  const out = planAccountLinks(input, { includePrivateIds: true });
  assert.deepEqual(out.privateReview, [{ status: 'dual_proof_required', wpIds: ['1'], appIds: [a().id] }]);
});
