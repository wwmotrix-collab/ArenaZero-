# Segurança e acesso — Arena Zerø

## Estado da branch de desenvolvimento
A branch `feature/battle-lobby-saas-v2` contém regras Firestore com negação padrão, exceções de leitura somente para projeções públicas versionadas e Cloud Functions para operações autenticadas. A PR #4 permanece aberta como rascunho. Isso não equivale a validação em produção.

### Regras atualmente implementadas no código
- `publicMatches/{token}` permite somente leitura direta (`get`) quando `projectionVersion == 2`.
- `publicRankings/current` permite somente leitura direta.
- Todas as outras coleções negam leitura e gravação do cliente por padrão.
- Cloud Functions usam Admin SDK, que não é limitado por essas regras e precisa validar UID/claims e propriedade em cada operação.

## Próxima validação
1. Implantar somente em projeto Firebase de staging.
2. Sanitizar convites públicos legados após backup/export.
3. Executar os testes funcionais descritos em `ativar-admin-global.md`.
4. Auditar cada callable e confirmar isolamento de tenant com duas arenas e duas contas distintas.
5. Só depois planejar App Check, limites de uso e revisão de produção.

## Modelo de dados recomendado
- Firebase Auth UID é a identidade; telefone é atributo de contato.
- Arena tem `ownerUid` e associação de membros com papéis.
- Jogador tem UID próprio; partidas públicas expõem uma projeção minimizada.
- Administrador global usa custom claim `platform_admin: true`, atribuída somente pelo Admin SDK.
- Nenhuma tela ou campo do cliente pode conceder privilégios.
- Escritas sensíveis passam por Cloud Functions ou transações com regras estritas.

## Regras de XP
- O cliente nunca escreve diretamente em `players.xp`, `players.mmr` ou eventos XP.
- Uma Cloud Function valida partida finalizada, participantes elegíveis e placar.
- A função usa transação Firestore e chave idempotente por partida/jogador.
- Atualização do perfil e criação do evento XP ocorrem atomicamente.
- Correções administrativas criam evento compensatório; nunca apagam histórico.

## Testes obrigatórios
Usar Firebase Emulator Suite e testes funcionais de staging para comprovar:
- visitante só lê campos públicos da convocação;
- player não altera XP/MMR;
- arena A não lê nem altera arena B;
- admin de arena não obtém privilégio global;
- usuário não autenticado não consegue ler documentos privados;
- conta comum não executa operações de administrador global.