# Conector OIDC Habitar — candidato de homologação, NÃO instalar em produção ainda

Este plugin contém o fluxo de login/vínculo ao ID existente do WordPress e não migra conteúdo. O código não usa e-mail para entrada sem um vínculo previamente comprovado. Não cria usuários nem altera a função WP, matrículas, autorizações VIP ou dados do Supabase.

## Pré-condições obrigatórias

- WP e APP de homologação isolados, HTTPS, dados fictícios, recuperação administrativa testada.
- Backup atualizado e restaurável dos dois ambientes, inclusive acervo externo ao diretório público; conferir também arquivos privados e Storage.
- Confirmar OAuth 2.1/OIDC do Supabase, assinatura assimétrica e URL de retorno exata. A configuração oficial ainda deve ser feita pelo **ATLAS/Infisical**, selecionando conta e projeto corretos, sem solicitar login no painel do Supabase e sem trocar o conector principal.
- Antes de habilitar qualquer cliente OAuth em produção, revisar todas as políticas RLS e Edge Functions: restringir tokens com claim client_id a identidade. Escopos openid/email não limitam, por si só, o acesso às APIs Supabase. Validar autenticação de perfis inativos, administração, revogação e isolamento dos tokens OAuth nas funções.
- Dependência: instalar e auditar `firebase/php-jwt` em ambiente de build, gerar composer.lock e conferir compatibilidade. Esta entrega não inclui vendor nem foi testada com uma troca OIDC real. Não carregar bibliotecas de usuário ou endpoints arbitrários.
- Validar a versão WordPress e o plugin HBC atuais. Foram usados WP 6.5 e HBC v0.3.3 no teste offline original; não substituir a versão de produção.

## Configuração somente depois de cumprir as pré-condições

Registrar cliente confidencial específico com PKCE S256, token_endpoint_auth_method client_secret_basic e callback HTTPS `/habitar-conta/retorno/`. Sem registro dinâmico. Configurar apenas pelo cofre aprovado, em ambiente separado, as constantes HBCUI_ISSUER, HBCUI_CLIENT_ID, HBCUI_CLIENT_SECRET e, por último, HBCUI_ENABLED. Jamais armazenar credenciais no Git ou em frontend. O código exige SDK disponível e rejeita configuração incompleta.

No APP de teste, configurar a tela de consentimento `/oauth/consent/` com o URL e publishable key do projeto exclusivamente de homologação, o client ID e callback exato. Habilitar o componente apenas depois de testar as restrições de API. A publicação descentralizada do site não habilita esse fluxo automaticamente.

Usar o shortcode `[hbc_conta_habitar]` na área do aluno na versão de teste, mantendo o login anterior. Primeira vinculação: entrar no WordPress pelo método anterior, clicar em vincular, autenticar/autorizar a conta do APP. O vínculo exige sessão WordPress original, nonce, cookie de transação, PKCE, prova do provedor e e-mail confirmado igual; o banco aplica unicidade. A função exclusiva de membro WordPress é exigida; administradores WP não podem vincular pelo fluxo comum.

## Limitações atualmente abertas

O teste local verifica regras de claims, integridade e permissões, não prova a assinatura criptográfica real, callback, cookies no domínio de produção, MFA, logout global, revogação imediata de sessões, proteção da API Supabase, nem recuperação em ambiente vivo. O conector ainda requer testes fim a fim com provedor real e usuário fictício não privilegiado. Não vincular a conta administrativa do APP nem usar os clientes existentes como teste. Não promover antes da homologação.

Para rollback, desabilitar HBCUI_ENABLED e o consentimento do APP; manter login local e dados. O conector não elimina tabelas nem usuários. Deixar vínculos revogados preservados para auditoria, com rotina administrativa de revogação e encerramento de sessões a implementar antes da disponibilização geral.
