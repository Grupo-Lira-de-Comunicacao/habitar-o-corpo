# Proteção do APP contra tokens de cliente OAuth — candidato

A conta única é uma integração de identidade; um token emitido para o cliente WordPress não deve autorizar acesso às APIs do APP, nem produzir privilégios de administração.

## Evidência e implementação candidata
A documentação oficial Supabase confirma que openid/email não limitam a Data API:
https://supabase.com/docs/guides/auth/oauth-server/token-security

O helper `supabase/functions/_shared/first-party-session.mjs` foi incluído no candidato de três funções conhecidas do APP, após autenticação do mesmo token com `auth.getUser` e antes de acessar dados próprios ou via service role. Não é um validador de assinatura e nunca pode ser chamado como substituto da verificação do provedor. Ele rejeita tokens com a claim client_id (inclusive vazia), papel incorreto, payload inválido e sub diferente do usuário autenticado.

`SQL_AUDITORIA_ISOLAMENTO_OAUTH.sql` é apenas uma consulta de revisão. Ela retorna propostas de políticas restritivas, sem gravar políticas nem dados. Não é uma migration. A lista deve ser reavaliada no projeto de staging, inclusive relações de Storage, permissões RPC, outras funções Edge e endpoints de gerenciamento. O inventário de funções realmente implantadas ainda não foi confirmado pela rota catalogada.

## Aceite ainda necessário
- Seis testes locais com tokens fictícios avaliaram apenas a regra de restrição de claims; somados aos 26 testes anteriores, 32 verificações Node passaram. Build do APP passou.
- Sem Deno e banco local nesta sessão, nenhuma função Edge foi executada contra Supabase real e as políticas sugeridas não foram aplicadas.
- Confirmar a forma de todos os tokens nativos existentes no ambiente de teste, inclusive recuperação e login por telefone, e preservar as rotas públicas esperadas. Não ativar OAuth enquanto não houver testes positivos e negativos com JWT reais.
- Homologar configuração governada do servidor OAuth/registro confidencial via ATLAS/Infisical, isolamento Data API/Storage/RPC/Edge, fluxo WP, backups restauráveis, logout, revogação, comprovação de titularidade e manutenção de papéis separados.
- Não promover este código na main nem aplicar SQL no banco em produção sem concluir esses critérios. O sistema de login atual segue funcionando de forma separada.
