# Arena Zerø — auditoria e plano SaaS v2

Data da auditoria: 2026-12-01  
Branch de trabalho: `feature/battle-lobby-saas-v2`

## Estado encontrado

O projeto atual é uma aplicação estática em HTML/CSS/JavaScript modular, Firebase Authentication e Cloud Firestore. Não há framework de componentes nem build step visível no repositório.

Funcionalidades já presentes:
- Cadastro e login de arena via telefone convertido em e-mail sintético no Firebase Auth.
- Cadastro de quadras e esportes dentro do documento da arena.
- Criação de partida, convite por token e lobby público.
- Confirmação de jogador, escolha de time e reservas.
- Ranking global por XP/MMR.
- Pós-jogo por consenso, validação da arena e cálculo de XP/MMR.
- Esboço de automação do pós-jogo em Cloud Functions.

## Bloqueadores encontrados

### Crítico — Firestore sem autorização

`firestore.rules` permite `read, write: if true` em arenas, quadras, esportes, partidas, participações, jogadores e rankings. Qualquer cliente com acesso ao projeto pode ler e alterar os dados dessas coleções. Não publicar produção com essas regras.

### Alto — identidade e autorização da arena

O fluxo de autenticação por Firebase Auth existe em `js/auth-phone-fix.js`, mas o app principal ainda mantém o ID da arena em `sessionStorage`. A sessão de interface não pode ser usada como autorização. Cada operação precisa validar `request.auth.uid` contra `arenas.ownerUid` via regras do Firestore.

### Alto — partida pública e token

O lobby é aberto pelo token armazenado no documento da partida. A regra de acesso público precisa ser desenhada sem permitir leitura ampla de dados pessoais ou escrita arbitrária no documento completo da partida. Recomenda-se separar uma projeção pública da partida e subcoleções de participação, com funções de servidor para confirmar presença e validar lotação.

### Alto — XP/MRR duplicado e não atômico

Existem dois caminhos de pontuação:
- `saveResult()` em `js/app.js`, com fórmula própria;
- `applyConsensusResult()` em `js/arena-postgame-review.js`, usando `js/postgame-engine.js`.

Os dois caminhos não compartilham um único serviço autoritativo. A atualização de vários jogadores e a finalização da partida ocorrem em operações separadas. Isso cria risco de corrida, divergência de fórmula e XP duplicado. A pontuação deve ser aplicada uma única vez por função transacional de servidor, com registro imutável `xpEvents/{matchId_playerId}` e chave idempotente.

### Alto — ranking global sem isolamento

`renderRanking()` consulta `players` globalmente. O produto precisa definir ranking global da plataforma, ranking por arena e ranking por esporte. A consulta atual não comprova isolamento ou consentimento para expor telefone e dados pessoais.

### Médio — progresso visual fixo

A camada `player-evolution-layer.js` usa percentuais estáticos (65% e 80%). O progresso precisa ser calculado a partir do XP real, nível atual e XP necessário para o próximo nível.

### Médio — modelo de arena incompleto

A arena mantém quadras e esportes embutidos, mas ainda não há cadastro estruturado de espaços/instalações, produtos, serviços, disponibilidade, preço e status. A evolução acrescenta `spaces[]` e `products[]` como catálogo inicial, preservando os campos existentes.

### Médio — experiência do lobby

O lobby tem identidade visual futurista e slots de times, mas não há atualização em tempo real confiável para eventos de entrada nem tema visual consistente por modalidade. O módulo `js/battle-lobby-experience.js` adiciona observação em tempo real, tema por esporte, banner de entrada, provocação esportiva leve para adversários e efeitos de celebração.

## Modelo SaaS proposto — três camadas

### 1. Player
- Perfil persistente por UID; telefone apenas como contato, não como identificador público.
- XP total e XP por esporte.
- Nível calculado por função central, sem campo de nível editável pelo cliente.
- MMR por esporte, partidas, vitórias, derrotas, empates e MVPs.
- Badges com critérios auditáveis.
- Histórico de XP em eventos imutáveis.
- Preferências de privacidade e visibilidade no ranking.

### 2. Arena
- Organização/tenant com proprietário e membros.
- Espaços: quadras, campos, salão, churrasqueira, estacionamento e outras instalações.
- Modalidades esportivas e regras de capacidade.
- Produtos e serviços: nome, categoria, preço, disponibilidade e status.
- Partidas, reservas, calendário, equipe e pagamentos.
- Métricas operacionais e ranking local.
- Dados sempre vinculados a `arenaId`.

### 3. Plataforma / Administrador
- Papel `platform_admin` atribuído exclusivamente por Firebase Admin SDK / custom claims.
- Administrador visualiza todas as arenas, jogadores, partidas, catálogo, métricas e denúncias.
- Admin de plataforma pode suspender/reativar arenas e moderar conteúdo.
- Admin de arena gerencia apenas seu tenant e equipe.
- Player acessa seu perfil, partidas e dados públicos autorizados.
- Nunca confiar em `isAdmin` armazenado em localStorage, sessionStorage ou documento editável pelo cliente.

## Matriz de acesso

| Ação | Player | Admin da arena | Admin plataforma |
|---|---:|---:|---:|
| Ver lobby público | Sim | Sim | Sim |
| Confirmar presença | Sim, apenas por fluxo validado | Sim | Sim |
| Editar catálogo da arena | Não | Sua arena | Todas |
| Criar/editar partidas | Não | Sua arena | Todas |
| Ver perfil privado próprio | Sim | Não, salvo necessidade operacional | Sim, com trilha de auditoria |
| Validar resultado | Não | Sua arena | Todas |
| Ajustar XP manualmente | Não | Não diretamente | Via ação auditada |
| Suspender arena | Não | Não | Sim |
| Ver painel global | Não | Não | Sim |

## Próximas fases recomendadas

1. Segurança: regras Firestore por UID/tenant, separar projeção pública de partida, testes com Emulator Suite, corrigir autenticação e funções privilegiadas.
2. Gamificação: unificar cálculo XP/MMR, transação idempotente, perfil do player, níveis reais, badges e histórico.
3. Arena: espaços, produtos/serviços, preços e disponibilidade; catálogo por arena.
4. Experiência de partida: lobby em tempo real, tema por modalidade, animação de entrada, celebração e provocações esportivas sem conteúdo ofensivo.
5. Administração global: custom claims, Cloud Functions, painel global, trilha de auditoria e suspensão de tenants.
6. QA: testes de autorização, fluxo de convite, concorrência de confirmações, XP duplicado, multi-tenant e acessibilidade/reduced motion.

## Critérios de aceite

- Um player não consegue editar XP, MMR, resultado ou dados de outro player.
- Uma arena não consegue consultar ou alterar outra arena.
- A página pública revela somente os campos necessários à convocação.
- O admin global é identificado por custom claim verificada no servidor.
- Um resultado gera no máximo um evento de XP por jogador e partida.
- O lobby reage a novas entradas sem recarregar a página.
- O tema muda conforme o esporte.
- Animações respeitam `prefers-reduced-motion`.
- Espaços e produtos são vinculados ao tenant correto.
- Testes de regras e funções passam no Firebase Emulator Suite.
