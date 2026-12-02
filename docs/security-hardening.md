# Arena Zerø — endurecimento de segurança Firestore

## Modelo de acesso

- O cliente web não lê nem grava coleções privadas diretamente.
- Operações de arena, jogador, partida, resultado, ranking administrativo e gestão passam por Cloud Functions autenticadas.
- O Firestore Admin SDK usado pelas Cloud Functions ignora Security Rules; portanto, cada callable deve validar autenticação, UID proprietário ou custom claim antes de acessar dados.
- A exceção pública de leitura é limitada a `get` em `publicMatches/{token}` (convite individual, sem listagem) e a `get` em `publicRankings/current`.
- Toda gravação por cliente está bloqueada. O catch-all nega qualquer coleção não explicitamente publicada.

## Migração aplicada na branch

- `js/app.js`: removidos fallbacks de leitura de `matches` e leitura direta de `arenas`; arena autenticada é obtida por `getOwnedArena`.
- `js/arena-dashboard-plus.js`: leitura de arena/partidas migrou para `getOwnedArena` e `listOwnedArenaMatches`; cancelamento usa `cancelOwnedMatch`.
- `js/battle-lobby-experience.js`: listener migrou da coleção privada `matches` para o documento público `publicMatches/{token}`.
- `js/auth-phone-fix.js` e `js/reserve-fix.js`: overrides antigos com autenticação por e-mail sintético e gravação direta foram desativados e removidos da página.
- `js/postgame-client.js`: experiência antiga de pós-jogo foi temporariamente desativada porque lia e gravava dados privados diretamente. Resultado, XP e MMR continuam disponíveis pelo fluxo servidor `submitMatchResult`; tarefas/revisões pós-jogo precisam de migração própria antes de reativação.
- `functions/arena-management.js`: adicionada callable `cancelOwnedMatch`, que valida arena proprietária e atualiza a partida e sua projeção pública em transação.

## Regras

- `publicMatches/{token}`: permite somente leitura individual; nega listagem e toda gravação.
- `publicRankings/current`: permite somente leitura individual; nega outros snapshots, listagem e gravação.
- Demais documentos: negados por padrão.

## Testes adicionados

`test/firestore.rules.test.mjs` cobre:
1. Leitura individual de convite público permitida.
2. Listagem e gravação de convites públicos negadas.
3. Leitura apenas do snapshot público atual.
4. Negação de leitura/gravação das coleções privadas para visitante e usuário autenticado.

Executar com:

```bash
npm install
npm run test:rules
```

O script usa o Firestore Emulator com projeto isolado `demo-arena-zero-rules`. Workflow GitHub Actions executa a suíte em PRs e pushes relevantes.

## Riscos e pendências antes de produção

- A suíte foi adicionada, mas precisa de execução verde no GitHub Actions; a validação estática não substitui o Emulator.
- Antes de publicar, verificar se existem documentos históricos em `publicMatches` com campos de telefone ou dados privados. A regra de leitura pública não sanitiza documentos existentes.
- Revisar todas as Cloud Functions, pois Admin SDK ignora Security Rules.
- Migrar e testar novamente tarefas/revisões pós-jogo antes de reativar a interface antiga.
- Verificar domínios autorizados, Phone Auth, limites/regiões de SMS, claims do administrador global e IAM.
- Não aplicar regras no projeto de produção até testes, revisão de dados históricos e plano de rollback.

**Esta branch não foi implantada nem mesclada em produção.**
