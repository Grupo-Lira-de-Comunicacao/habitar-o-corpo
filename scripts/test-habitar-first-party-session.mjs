import test from 'node:test';
import assert from 'node:assert/strict';
import { isFirstPartyVerifiedSession } from '../supabase/functions/_shared/first-party-session.mjs';

const userId = '00000000-0000-4000-8000-000000000001';
const standard = {sub:userId, role:'authenticated', aud:'authenticated'};
const fake = claims => ['eyJhbGciOiJub25lIn0', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'not-a-real-signature'].join('.');
// The fixture is intentionally unsigned. The helper MUST only be called after real auth.getUser succeeds.
test('sessão nativa com usuário verificado pelo provedor', () => assert.equal(isFirstPartyVerifiedSession(fake(standard),userId),true));
test('token de cliente OAuth rejeitado', () => assert.equal(isFirstPartyVerifiedSession(fake({...standard,client_id:'oauth-client'}),userId),false));
test('claim client_id vazia ou nula rejeitada', () => {
 for (const client_id of ['',null,0,false]) assert.equal(isFirstPartyVerifiedSession(fake({...standard,client_id}),userId),false);
});
test('usuário diferente rejeitado', () => assert.equal(isFirstPartyVerifiedSession(fake(standard),'different'),false));
test('papel de serviço ou anônimo rejeitado', () => {
 for(const role of ['service_role','anon',null]) assert.equal(isFirstPartyVerifiedSession(fake({...standard,role}),userId),false);
});
test('token malformado, payload inválido e sessão sem verificação rejeitados', () => {
 for(const token of ['abc','a.!.b','a.eA.b','a.bnVsbA.b',null]) assert.equal(isFirstPartyVerifiedSession(token,userId),false);
 assert.equal(isFirstPartyVerifiedSession(fake(standard),''),false);
});
