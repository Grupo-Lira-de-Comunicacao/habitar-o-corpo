import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const block = (name) => source.match(new RegExp(`^(?:async )?function ${name}\\([^\\n]*\\) \\{[\\s\\S]*?^\\}`, "m"))?.[0];
const functions = ["renderAdminLogin", "submitAdminLogin", "submitPasswordRecovery", "submitNewPassword"].map(block);
assert(functions.every(Boolean));

function harness({ role = "admin", loginError = false, backendError = false } = {}) {
  const button = { disabled: false }, message = { textContent: "" }, calls = [];
  const session = { access_token: "synthetic" };
  const state = { admin: null, authSession: null };
  const box = {
    FormData: class { constructor(form) { this.e = Object.entries(form.data); } entries() { return this.e; } },
    document: { querySelector: () => message },
    window: { setTimeout: (fn) => fn() },
    location: { origin: "https://local.example" },
    state,
    normalizeEmail: (s) => String(s).trim().toLowerCase(),
    setRoute: (route) => calls.push(["route", route]),
    loadAccount: async (next) => {
      state.admin = null;
      state.authSession = next;
      if (next && backendError) throw Error("unexpected simulated provider response");
      if (next && role === "admin") state.admin = { id: "synthetic-admin" };
    },
    authClient: { auth: {
      signInWithPassword: async ({ email, password }) => { calls.push(["password", email, password]); return loginError ? { error: new Error("internal") } : { data: { session } }; },
      signOut: async ({scope}) => calls.push(["logout", scope]),
      resetPasswordForEmail: async (email, {redirectTo}) => { calls.push(["recovery", email, redirectTo]); return {}; },
      updateUser: async ({password}) => {calls.push(["update", password]); return {};},
    } },
  };
  const api = runInNewContext(functions.join("\n")+"\n({renderAdminLogin,submitAdminLogin,submitPasswordRecovery,submitNewPassword})", box);
  const event = (data) => ({ preventDefault() {}, currentTarget: { data, querySelector: () => button, elements: { password: { value: data.password } } } });
  return { api, event, message, calls, button, state };
}
test("Tela administrativa usa e-mail e senha e oferece recuperação", () => {
  const { api } = harness();
  assert.match(api.renderAdminLogin(), /autocomplete="username"/);
  assert.match(api.renderAdminLogin(), /type="password"/);
  assert.match(api.renderAdminLogin(), /data-route="recuperar-senha"/);
  assert.doesNotMatch(api.renderAdminLogin(), /Enviar link de acesso/);
});
test("Dois administradores fictícios entram por senha sem envio de e-mail", async () => {
  for (const email of ["admin-um@example.test", "admin-dois@example.test"]) {
    const { api, event, calls, button } = harness();
    const e = event({ email: email.toUpperCase(), password: "senha-ficticia" });
    await api.submitAdminLogin(e);
    assert.deepEqual(calls, [["password", email, "senha-ficticia"], ["route", "admin"]]);
    assert.equal(e.currentTarget.elements.password.value, "");
    assert.equal(button.disabled, false);
  }
});
test("Conta normal autenticada não entra no painel", async () => {
  const { api, event, calls, message, state } = harness({role:"client"});
  await api.submitAdminLogin(event({email:"cliente@example.test",password:"senha-ficticia"}));
  assert.deepEqual(calls.map(x=>x[0]), ["password","logout"]);
  assert.equal(state.authSession, null);
  assert.match(message.textContent, /Não foi possível/);
});
test("Senha inválida ou falha do provedor não abre painel", async () => {
  for (const options of [{loginError:true}, {backendError:true}]) {
    const {api,event,calls,message}=harness(options);
    await api.submitAdminLogin(event({email:"admin@example.test",password:"senha-ficticia"}));
    assert(!calls.some(x=>x[0]==="route"));
    assert.match(message.textContent, /Não foi possível/);
    assert.doesNotMatch(message.textContent, /internal|unexpected/);
  }
});
test("Recuperação usa a mesma URL autorizável e só ocorre quando solicitada", async () => {
  const {api,event,calls,message}=harness();
  await api.submitPasswordRecovery(event({email:"admin@example.test"}));
  assert.deepEqual(calls, [["recovery","admin@example.test","https://local.example/?next=nova-senha"]]);
  assert.match(message.textContent, /Se este e-mail estiver cadastrado/);
});
test("Redefinição recusa confirmação divergente, aceita senha confirmada", async () => {
  const {api,event,calls}=harness();
  await api.submitNewPassword(event({password:"senha-redefinida",passwordConfirm:"outra"}));
  assert.equal(calls.length,0);
  await api.submitNewPassword(event({password:"senha-redefinida",passwordConfirm:"senha-redefinida"}));
  assert.deepEqual(calls,[["update","senha-redefinida"],["route","minha-conta"]]);
});
