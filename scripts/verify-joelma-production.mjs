import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

const requiredFiles = [
  'public/index.html',
  'public/app.js',
  'public/library.js',
  'public/styles.css',
  'public/manifest.json',
  'public/service-worker.js',
  'public/assets/hero-joelma.jpg',
  'public/icons/icon.svg',
  'public/icons/icon-192.png',
  'public/icons/icon-512.png',
  'public/icons/icon-512-maskable.png',
  'public/icons/favicon.png',
  'public/icons/apple-touch-icon.png',
  'supabase/functions/joelma-auth/index.ts',
  'supabase/functions/joelma-booking/index.ts',
  'docs/AUTH_V2.md',
];

for (const file of requiredFiles) {
  assert(fs.existsSync(file), `Arquivo obrigatório ausente: ${file}`);
}

const forbiddenLegacyPaths = [
  '.env.example',
  '.eslintrc.json',
  '.prettierignore',
  '.prettierrc',
  'app.js',
  'assets',
  'booking-automation.js',
  'icons',
  'index.html',
  'manifest.json',
  'next-env.d.ts',
  'next.config.ts',
  'postcss.config.mjs',
  'public/booking-automation.js',
  'src',
  'styles.css',
  'supabase.schema.md',
  'tailwind.config.ts',
  'teste-f2ef49-inscricao.css',
  'teste-f2ef49-inscricao.html',
  'teste-landing.css',
  'teste-landing.html',
  'tsconfig.json',
];

for (const legacyPath of forbiddenLegacyPaths) {
  assert(!fs.existsSync(legacyPath), `Legado ainda presente: ${legacyPath}`);
}

const app = read('public/app.js');
const index = read('public/index.html');
const serviceWorker = read('public/service-worker.js');
const bookingBackend = read('supabase/functions/joelma-booking/index.ts');
const manifest = JSON.parse(read('public/manifest.json'));

assert(manifest.name === 'Habitar o Corpo', 'Manifesto PWA com nome incorreto');
assert(manifest.short_name === 'Joelma Souza', 'Manifesto PWA com short_name incorreto');
assert(manifest.theme_color === '#1F3A33', 'Manifesto PWA com cor de tema incorreta');
assert(index.includes('<title>Habitar o Corpo | Joelma Souza</title>'), 'Título oficial ausente');
assert(index.includes('/app.js'), 'app.js não está carregado pelo index');
assert(!index.includes('booking-automation.js'), 'Index ainda carrega automação legada');
assert(!index.includes('/admin-password-login.js'), 'Index não deve carregar o script legado de login administrativo');
assert(app.includes('data-route="admin-login">Acesso administrativo</button>'), 'Login comum não oferece atalho para o painel administrativo');
assert(app.includes('setRoute(state.admin ? "admin" : "minha-conta")'), 'Conta administrativa autenticada não é redirecionada ao painel');

const bottomNav = index.match(/<nav class="bottom-nav[^"]*"[^>]*>[\s\S]*?<\/nav>/)?.[0] || '';
assert(bottomNav.includes('href="#home" data-nav="home">Início</a>'), 'Menu móvel não expõe Início');
assert(bottomNav.includes('href="#agendar" data-nav="agendar">Agendar</a>'), 'Menu móvel não expõe Agendar');
assert(bottomNav.includes('href="#minha-conta" data-nav="minha-conta">Minha Agenda</a>'), 'Menu móvel não expõe Minha Agenda');
assert(bottomNav.includes('href="#admin" data-nav="admin">Admin</a>'), 'Menu móvel não preserva o painel Admin para a administradora');
assert(!bottomNav.includes('href="#servicos"'), 'Menu móvel clean não deve duplicar Serviços do site institucional');
assert(bottomNav.includes('href="#vip-login" data-nav="vip-login">VIP 18+</a>'), 'Menu móvel deve expor a Área VIP 18+');
assert(!bottomNav.includes('href="#clientes"'), 'Menu móvel não deve expor Clientes como atalho administrativo separado');
assert(bookingBackend.includes('const clientProfiles = (profilesResult.data ?? []).filter'), 'Backend administrativo ainda não separa administradores da lista de clientes');
assert(bookingBackend.includes('String(profile.email ?? "").toLowerCase() !== user.email.toLowerCase()'), 'Backend administrativo ainda pode retornar o próprio perfil da administradora como cliente');

assert(app.includes('/functions/v1/joelma-booking'), 'Frontend não está ligado ao backend de agendamento');
assert(app.includes('/functions/v1/joelma-auth'), 'Frontend não está ligado ao backend de autenticação');
assert(app.includes('Authorization: `Bearer ${state.authSession.access_token}`'), 'Agendamento autenticado não está preservado');
assert(app.includes('function renderPrivacy()'), 'Política de Privacidade não foi preservada');
assert(app.includes('privacidade: renderPrivacy'), 'Rota de privacidade não foi preservada');
assert(app.includes('apiRequest("upsert-service"'), 'CRUD de serviços não está ligado ao backend');
assert(app.includes('apiRequest("upsert-vip-content"'), 'CRUD VIP não está ligado ao backend');
assert(app.includes('apiRequest("archive-vip-content"'), 'Arquivamento VIP não está ligado ao backend');
assert(!app.includes('11987080279'), 'Pix provisório ainda está hardcoded');
assert(!app.includes('dQw4w9WgXcQ'), 'Vídeo VIP de demonstração ainda existe');
assert(!app.includes('images.unsplash.com/photo-1596178060810'), 'Imagem VIP de demonstração ainda existe');
assert(serviceWorker.includes('habitar-o-corpo-pwa-'), 'Service worker oficial não identificado');

const library = read('public/library.js');
assert(app.includes('"meus-materiais": privateLibrary.render'), 'Rota de biblioteca privada ausente');
assert(index.includes('href="#meus-materiais"'), 'Atalho de biblioteca ausente');
assert(library.includes('createSignedUrl(fresh.object_path,120)'), 'URL temporária de arquivo ausente');
assert(!library.includes('getPublicUrl'), 'Biblioteca não deve gerar URLs públicas');
const librarySyntax = spawnSync(process.execPath, ['--check', 'public/library.js'], { encoding: 'utf8' });
assert(librarySyntax.status === 0, 'Falha de sintaxe em library.js: '+librarySyntax.stderr);
const syntax = spawnSync(process.execPath, ['--check', 'public/app.js'], { encoding: 'utf8' });
if (syntax.status !== 0) {
  throw new Error(`Falha de sintaxe em public/app.js:\n${syntax.stderr || syntax.stdout}`);
}

function scanTextFiles(dir, findings = []) {
  if (!fs.existsSync(dir)) return findings;
  const legacyBrand = ['ATTUAL', 'ONE'].join(' ');
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.git', 'node_modules', 'dist'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanTextFiles(full, findings);
      continue;
    }
    if (!/\.(?:md|json|js|mjs|ts|html|css|sql)$/i.test(entry.name)) continue;
    const text = read(full);
    if (text.toUpperCase().includes(legacyBrand)) findings.push(full);
  }
  return findings;
}

const staleBrandFiles = scanTextFiles('.');
assert(staleBrandFiles.length === 0, `Referências de marca legada ainda presentes: ${staleBrandFiles.join(', ')}`);

console.log('Habitar o Corpo cleanup invariants: OK');
