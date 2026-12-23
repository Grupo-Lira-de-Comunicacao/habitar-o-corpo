# Conta Habitar — status da homologação técnica

## Estado
Candidato de homologação desabilitado por padrão. Não promover ao ambiente de produção. O login anterior e as autorizações existentes permanecem independentes. Nenhum cadastro, agenda, matrícula, direito VIP ou conteúdo é alterado por esta entrega.

## Governança
O acesso a Supabase do Grupo Lira é por ATLAS/Infisical, selecionando a conta e o projeto autorizados. Não trocar a conexão principal nem pedir senhas ou tokens do Supabase. Usar capacidades catalogadas, com aprovação e backup conforme as regras aplicáveis. Consultas de metadados foram possíveis pela rota aprovada, mas a configuração/registro de cliente OAuth ainda requer capacidade governada e ambiente isolado.

## Validações locais
- Build e verificação de invariantes APP: aprovados.
- 26 testes Node: 12 de planejamento de vínculo, 8 de consentimento e 6 de administração preexistentes: aprovados.
- 24 verificações de cenário no harness local WordPress 6.5 com HBC v0.3.3, utilizando identidades fictícias: aprovadas na sessão de execução inicial. O harness não acompanha este pacote; a versão atual de produção ainda precisa ser testada.
- A integração OIDC real (incluindo assinatura criptográfica do provedor, troca de código, cookies e logout global) não foi homologada. A dependência PHP-JWT deve ser instalada, fixada com lockfile e auditada no ambiente separado.

## Bloqueio antes do primeiro piloto
O token OAuth destinado ao WordPress precisa ser limitado à identidade e não deve autorizar APIs, dados ou funções privilegiadas no Supabase. Os escopos de identidade não substituem essa separação. Antes de habilitar o servidor OAuth, inventariar RLS de todas as tabelas acessíveis, storage, views, RPC (inclusive SECURITY DEFINER), funções Edge que aceitam JWT, papéis e privilégios. Em homologação, implementar políticas restritivas e verificações de claims do token validado em todas as superfícies relevantes; não confiar em claims extraídos sem validar a assinatura. Testar negativa de leitura/escrita, administração e agenda com token de cliente OAuth e positiva dos fluxos originais. Nunca aplicar SQL genérico destrutivo nem desabilitar RLS para resolver falhas.
 
## Etapas restantes
1. Confirmar snapshot restaurável dos ambientes atuais e criar ambientes isolados, sem exportar cadastros ao Git.
2. Preparar a capacidade ATLAS/Infisical de configuração e registro OAuth e validar suporte oficial ao recurso de autenticação.
3. Implementar e testar isolamento de APIs, assinatura, revogação e sessões, dependências e compatibilidade na versão WordPress/HBC efetiva.
4. Executar piloto com conta fictícia não privilegiada, mantendo contingência de login anterior.
5. Verificar permissões individuais de aluno e VIP, fluxos de cadastro, aprovação/recusa, agendamento, recuperação e acesso móvel. Comparar integridade e contagens de registros e conteúdo.
6. Somente depois de aprovação da homologação, ativar progressivamente; caso de erro, desabilitar a integração sem apagar contas, vínculos ou conteúdos.

Ver plano completo em HOMOLOGACAO_CONTA_UNICA.md e README do conector.
