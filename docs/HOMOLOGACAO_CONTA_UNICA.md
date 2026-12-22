# Conta Habitar — homologação da identidade única

**Estado:** preparação offline, não ativada. Este pacote não altera o APP, WordPress, Supabase, pagamentos ou notificações.

## Objetivo

Uma identidade Habitar para agenda, área do aluno e área VIP, mantendo todos os registros, IDs, históricos, arquivos, autorizações individuais e prazos de acesso. Identidade comum não significa acesso universal aos conteúdos.

## Arquitetura proposta

- Supabase Auth como provedor de identidade da conta Habitar existente, após validar o protocolo e sua disponibilidade no projeto. Avaliar OAuth 2.1/OIDC (Authorization Code + PKCE) em ambiente de homologação; não desenvolver troca própria de tokens.
- WordPress mantém usuários, IDs, autorização de conteúdo, funções administrativas e seus dados existentes. Após a prova de titularidade, mapear cada ID WordPress a um UUID Supabase mediante um registro de vínculo único, auditável e revogável. Os dois lados precisam validar sessão e titularidade no servidor; e-mail coincidente não comprova titularidade. Administradores exigem um fluxo separado de validação sem promoção ou sincronização de poderes.
- Vínculo de identidade não cria acesso a cursos nem ao VIP, não renova prazo, não altera aprovação e não transforma cliente em aluno. Autorizações continuam sendo verificadas no servidor, considerando revogação, validade e estado da conta.
- Manter login anterior como contingência durante o piloto. Não copiar hashes de senha, senhas, tokens, chaves ou sessões. Nunca desligar o login existente antes de homologação e recuperação administrativa independente.
- Não mover conteúdo para a biblioteca nova nesta etapa. Caso haja migração posterior de arquivos, preservar originais, metadados, IDs legados e controles de acesso e verificar integridade antes de liberar.

## Simulação offline

O script `scripts/habitar-account-link-plan.mjs` recebe snapshots completos, incluindo administradores, não membros e vínculos anteriores. Só recomenda revisões, sem operações externas. Não consulta banco, rede ou arquivos de mídia. O CLI exibe apenas contagens por status; não imprime e-mail ou IDs. A API JS permite relatório detalhado por ID somente em sessão privada; não publicar esse relatório.

Exemplo exclusivamente fictício:

```json
{
  "inventoryComplete": true,
  "wordpress": [
    {"id":"1","email":"aluno@example.test","memberOnly":true,"enabled":true,"privileged":false}
  ],
  "app": [
    {"id":"00000000-0000-4000-8000-000000000001","email":"aluno@example.test","confirmed":true,"active":true,"privileged":false}
  ],
  "existingLinks": []
}
```

`inventoryComplete` só pode ser marcado após confrontar contagens com a origem, incluindo todos os usuários e vínculos anteriores. Não usar inferência a partir de campos faltantes. `memberOnly` indica função de membro sem poderes superiores, `enabled` indica conta não bloqueada sob as regras atuais do WP; `privileged` deve incluir qualquer privilégio administrativo ou de edição privilegiada (não somente o nome do papel). No APP, `active` corresponde ao perfil habilitado, `confirmed` à confirmação autenticada e `privileged` à autorização administrativa efetiva. ID WordPress como string decimal; UUID em minúsculas. Nunca incluir senha, token, cookie ou hash de senha.

```sh
node --test scripts/test-habitar-account-link-plan.mjs
node scripts/habitar-account-link-plan.mjs /caminho/privado/inventario.json
npm run verify
```

- `dual_proof_required`: correspondência única; exigir autenticação em ambos os sistemas e consentimento explícito do titular.
- `identity_conflict`, `existing_link_conflict`: colisão ou vínculo órfão; não vincular.
- `administrative_review`: fluxo administrativo separado.
- `blocked_or_unverified`: vínculo suspenso até revisão de permissões, estado e confirmação.
- `wordpress_only_review`, `app_only_review`: manter conta original. Criar convite/registro correspondente somente depois de autorização individual, sem conceder acesso a conteúdos automaticamente.
- `existing_link_review`, `existing_link_revalidate`, `invalid_email_review`: preservar e revalidar registros sem exclusão ou nova associação.

**Nenhum status autoriza operação de escrita.** A saída não faz prova de titularidade nem emite autorização. Inventário incompleto ou metadados inconsistentes encerram a simulação. Não armazenar exportações de usuários no Git.

## Passos e critérios de aceite

1. Inventário atual e backup integral: WP (banco, plugins, uploads, acervo privado e configurações), Supabase (banco incluindo Auth, funções, RLS, metadados e objetos do Storage), configuração de deployment. Backups confidenciais, armazenamento seguro, checksum e restauração isolada testada. Checar contagens e integridade antes e após.
2. Executar simulação em exportações privadas completas. Revisar todas as colisões. Não registrar nem enviar dados de usuários para repositório público. 
3. Homologação do provedor OIDC e cliente WP em ambiente isolado, com URLs de retorno exatas, validação de issuer/audience/assinatura/nonce/expiração, PKCE, state, proteção CSRF, reautenticação para vínculo/revogação e isolamento de sessões. Usar apenas credenciais do ambiente de teste em cofre autorizado; nenhuma chave em frontend. Não habilitar recurso beta em produção sem validar riscos, disponibilidade e rollback.
4. Piloto: uma conta de teste não privilegiada; provar titularidade de ambos os lados; acesso ao APP e ao WP com identidade Habitar, recuperar sessão, sair de ambos os sites, redefinir senha e validar comportamento em navegador novo e dispositivo móvel.
5. Matriz de testes:

| Fluxo | Aceite |
| --- | --- |
| Cadastro e convite | cadastro real preservado; teste controlado recebe convite; aprovação e recusa continuam funcionando |
| Conta duplicada | nega vínculo automático; não sobrescreve nenhuma conta |
| Aluno | só acessa seus materiais concedidos; sem VIP não acessa o VIP |
| VIP | acesso individual e por prazo; bloqueado se expirado/revogado; confirmação etária preservada |
| Conteúdo privado | acesso direto sem autorização negado; URL temporária expira, revisão e publicação preservadas |
| Agenda | histórico preservado; agendamento de teste, cancelamento e alteração sem notificar clientes reais |
| Administração | funções existentes preservadas; usuário comum não acessa gestão; login administrativo de contingência |
| Sessão e recuperação | sem HTTP 500, sem limpar cache; logout, retorno, redefinição e troca de navegador |
| Dados e links | contagens e IDs conferidos; arquivos abrem; links externos, celular e PWA preservados |
| Recuperação | desabilitar integração volta ao login antigo, sem excluir contas ou links; restauração isolada aprovada |

6. Só após aceite de cada fase e checks positivos, promover gradualmente. Não apagar base antiga. Interromper rollout diante de falha de autenticação, alteração indevida de permissão, registro desaparecido ou divergência de integridade. Guardar auditoria de decisões sem segredos.

## Validação desta entrega

Testes unitários offline do planejador: 12 cenários (correspondência, duplicidade, privilégios, inatividade, conta exclusiva, aliases, vínculo anterior, conflito de vínculo, órfão, inventário inválido, idempotência e minimização de dados). Isso não equivale a testar SSO, permissões reais nem a publicar a unificação.
