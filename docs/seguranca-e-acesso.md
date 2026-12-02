# Segurança e acesso — Arena Zerø

## Estado atual: NÃO LIBERAR PRODUÇÃO

As regras Firestore atuais liberam leitura e escrita irrestritas nas coleções de negócio. Esta branch não substitui as regras por uma política presumida, porque o lobby público atual depende de leitura de partidas por token e uma regra genérica de bloqueio poderia interromper convites e reservas.

## Arquitetura de autorização necessária

- Firebase Auth UID é a identidade; telefone é atributo de contato.
- Arena tem `ownerUid` e associação `members/{uid}` com papel.
- Jogador tem UID próprio; partidas públicas expõem uma projeção minimizada.
- Administrador global usa custom claim `platform_admin: true`, atribuída somente pelo Admin SDK.
- Nenhuma tela ou campo do cliente pode conceder privilégios.
- Escritas sensíveis (confirmar participação, finalizar resultado, aplicar XP/MMR, alterar papéis e suspender arena) devem passar por Cloud Functions ou transações com regras estritas.

## Modelo de dados recomendado

```text
arenas/{arenaId}
arenas/{arenaId}/members/{uid}
arenas/{arenaId}/spaces/{spaceId}
arenas/{arenaId}/products/{productId}
matches/{matchId}
matches/{matchId}/participants/{uid}
publicMatches/{publicToken}
players/{uid}
players/{uid}/xpEvents/{eventId}
platformAudit/{eventId}
```

## Regras de XP

- O cliente nunca escreve diretamente em `players.xp`, `players.mmr` ou `xpEvents`.
- Uma Cloud Function valida partida finalizada, participantes elegíveis, placar e consenso.
- A função usa transação Firestore e chave idempotente `{matchId}_{playerUid}`.
- A atualização do perfil e criação do evento XP ocorrem atomicamente.
- Correções administrativas criam evento compensatório; nunca apagam o histórico.

## Testes obrigatórios

Usar Firebase Emulator Suite e `@firebase/rules-unit-testing` para comprovar:
- visitante só lê campos públicos da convocação;
- player só atualiza a própria participação permitida;
- player não altera XP/MMR;
- arena A não lê nem altera arena B;
- admin de arena não obtém privilégio global;
- platform_admin pode executar ações globais autenticadas;
- usuário não autenticado não consegue ler documentos privados.

Não aplicar regras finais antes de implementar o fluxo `publicMatches` e confirmar o UID real do primeiro administrador global.
