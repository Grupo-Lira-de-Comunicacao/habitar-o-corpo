import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.3";
import { oauthConfig } from './config.js';
import { validatedConfig, authorizationId, permittedDetails, safeReturn } from './policy.js';

const $ = id => document.getElementById(id);
const status = $('status'), login = $('login'), consent = $('consent');
const config = validatedConfig(oauthConfig);
const id = authorizationId(location.search);
const fail = message => { status.textContent = message; login.hidden = true; consent.hidden = true; };
let auth, verifiedUserId = null, working = false;

// Do not expose credentials to WordPress or place tokens in URLs. This page is on the APP origin
// and uses the same Supabase-managed session as the APP; no token is copied out of that session.
if (!config) {
  fail('A integração está em homologação. Continue usando o acesso atual.');
} else if (!id) {
  fail('Solicitação de acesso inválida ou expirada. Volte ao portal e tente novamente.');
} else {
  auth = createClient(config.supabaseUrl,config.publishableKey,{
    auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}
  }).auth;
  void prepare();
}

function returnToPortal(data) {
  const target = safeReturn(data?.redirect_url, oauthConfig);
  if (!target) throw new Error('invalid_callback');
  location.replace(target);
}

async function prepare() {
  login.hidden = true; consent.hidden = true;
  status.textContent = 'Verificando sua conta Habitar…';
  try {
    const { data: { user }, error } = await auth.getUser();
    if (error || !user) {
      status.textContent = 'Entre com sua conta Habitar do aplicativo para continuar.';
      login.hidden = false;
      return;
    }
    if (!user.email || !user.email_confirmed_at) {
      fail('Confirme o e-mail da sua conta antes de continuar.');
      return;
    }
    verifiedUserId = user.id;
    const { data, error: detailError } = await auth.oauth.getAuthorizationDetails(id);
    if (detailError || !data) throw new Error('invalid_request');
    // The provider may return a code for previously granted consent; allow only the registered callback.
    if (data.redirect_url && !data.authorization_id) {
      returnToPortal(data); return;
    }
    if (data.user?.id !== verifiedUserId || !permittedDetails(data,oauthConfig,id)) throw new Error('unrecognized_client');
    $('account').textContent = user.email;
    status.textContent = 'Confirme se deseja continuar para o Portal Habitar.';
    consent.hidden = false;
  } catch {
    fail('Não foi possível validar esta solicitação. Inicie o acesso novamente pelo portal.');
  }
}
login.addEventListener('submit', async event => {
  event.preventDefault();
  if (!auth || working) return;
  working = true; const btn = login.querySelector('button'); btn.disabled = true;
  status.textContent = 'Entrando…';
  let password = login.elements.password.value;
  try {
    const email = login.elements.email.value.trim();
    const { error } = await auth.signInWithPassword({email,password});
    if (error) throw new Error('invalid_credentials');
    login.reset(); await prepare();
  } catch {
    status.textContent = 'E-mail ou senha inválidos, ou confirmação pendente.';
  } finally {
    password = ''; login.elements.password.value = ''; btn.disabled = false; working = false;
  }
});
async function decide(approved) {
  if (!auth || working || consent.hidden) return;
  working = true;
  $('approve').disabled = $('deny').disabled = true;
  try {
    const {data:{user},error} = await auth.getUser();
    if (error || !user || user.id !== verifiedUserId || !user.email_confirmed_at) throw new Error('session_changed');
    const response = approved
      ? await auth.oauth.approveAuthorization(id,{skipBrowserRedirect:true})
      : await auth.oauth.denyAuthorization(id,{skipBrowserRedirect:true});
    if (response.error) throw new Error('invalid_decision');
    returnToPortal(response.data);
  } catch {
    fail('A autorização não pôde ser finalizada. Volte ao portal e tente novamente.');
  } finally { working = false; }
}
$('approve').addEventListener('click',()=>void decide(true));
$('deny').addEventListener('click',()=>void decide(false));
