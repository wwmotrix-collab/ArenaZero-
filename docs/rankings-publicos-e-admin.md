# Rankings públicos e administração global — especificação v1

## Objetivo

Preparar o Arena Zerø para publicar rankings confiáveis de arenas, modalidades e atletas, sem transformar o painel administrativo na única forma de acesso. A página pública apresenta os rankings; o ADM configura, supervisiona e audita a publicação.

## Experiência pública

Criar uma área pública `/rankings` com quatro entradas:

1. **Arenas** — ranking geral de arenas e filtros por cidade/região e modalidade.
2. **Esportes** — modalidades ordenadas por atividade, com partidas concluídas, atletas ativos e arenas ativas que oferecem a modalidade.
3. **Jogadores** — ranking geral de atletas.
4. **Por esporte** — ranking de atletas filtrado por modalidade.

Para jogadores, oferecer visões Geral, Feminino e Masculino somente quando a pessoa tiver informado voluntariamente a categoria de exibição. O ranking geral permanece disponível independentemente dessa escolha; não inferir gênero por nome, foto ou qualquer outro dado. Prever opção de não exibir perfil/ranking publicamente e respeitar idade, consentimento e regras específicas para menores.

Cada ranking deve oferecer período Geral/Histórico, Temporada, últimos 30 dias e últimos 7 dias, com data da última atualização. Perfis públicos mostram somente nome de exibição, avatar opcional, esporte, nível, XP, posição e estatísticas esportivas autorizadas. Nunca expor telefone, e-mail, UID, dados de pagamento ou localização residencial.

## Critérios e métricas

### Jogadores
- Separar XP de participação/progressão de habilidade competitiva (MMR). Não usar XP puro como sinônimo de melhor atleta.
- Ranking competitivo ordenado por rating/MMR específico do esporte, com mínimo configurável de partidas válidas e critério de desempate publicado.
- Ranking de engajamento separado, por XP, partidas confirmadas/concluídas e presença.
- Calcular vitórias, derrotas, empates, partidas válidas e taxa de vitória por modalidade.
- Resultados só contam depois de finalização validada; aplicação idempotente para não duplicar XP/MMR.

### Arenas
- Não ordenar apenas por quantidade bruta de partidas.
- Publicar indicadores separados: atividade (partidas concluídas), atletas únicos ativos, crescimento no período e avaliação/reputação verificada quando existir.
- Não criar nota composta até que pesos, origem dos dados e critérios antifraude estejam definidos e publicados.
- Exibir quantidade de dados e período para contextualizar cada posição.

### Esportes
- Ranking de popularidade por partidas concluídas e atletas ativos.
- Exibir número de arenas que oferecem o esporte e evolução temporal.
- Não confundir volume de partidas com qualidade/desempenho.

## Administração global (ADM)

Criar seção Rankings no `/admin.html` para o administrador da plataforma:
- escolher escopo: global, esporte, arena e temporada;
- configurar períodos, mínimos de partidas, regras de desempate e visibilidade;
- visualizar prévia pública antes de publicar;
- suspender uma publicação em caso de contestação ou suspeita de fraude;
- consultar histórico de alterações, reprocessamentos e auditoria;
- reprocessar agregações com registro do motivo.

O administrador global configura regras e acompanha todos os tenants. Administradores de arena veem somente seus próprios dados e rankings locais.

## Dados e arquitetura sugeridos

Manter os documentos operacionais atuais como fonte de verdade e gerar agregações derivadas no servidor:

- `rankingSnapshots/{scope_period_sport_gender}`: snapshot publicado, posição, identificador público, métricas, período e `generatedAt`.
- `playerSportStats/{playerId_sportId}`: partidas válidas, vitórias, empates, derrotas, XP, MMR/rating, última partida e elegibilidade.
- `arenaStats/{arenaId_period}`: partidas concluídas, atletas únicos, esportes oferecidos, crescimento e métricas de reputação.
- `sportStats/{sportId_period}`: partidas, atletas ativos, arenas ativas e crescimento.
- `rankingConfig/{scope}`: regras publicadas, mínimos, períodos, privacidade e versão da fórmula.

As agregações devem ser produzidas por Cloud Functions/rotinas confiáveis, não por gravação livre do navegador. As consultas públicas leem apenas snapshots minimizados e publicados. Não abrir as coleções privadas de jogadores, arenas, pagamentos ou partidas para visitantes.

## Progresso verificado na branch feature/battle-lobby-saas-v2

| Item | Estado atual |
|---|---|
| Ranking de jogadores dentro do contexto de arena | Parcial: lista até 50 por XP |
| Filtro de jogador por esporte | Parcial: usa `statsBySport` quando disponível |
| XP, níveis e barra de evolução | Implementado na branch; precisa integração/testes reais |
| MMR e estatísticas por esporte | Campos exibidos; cálculo agora tem callable transacional na branch, ainda sem teste integrado |
| Ranking global de jogadores entre arenas | Não implementado |
| Ranking feminino/masculino com preferência e privacidade | Não implementado |
| Ranking de arenas | Não implementado |
| Ranking de esportes | Não implementado |
| Página pública de rankings | Não implementada |
| Painel ADM: totais globais e lista paginada de arenas | Implementado na branch |
| Painel ADM: gestão/configuração/publicação dos rankings | Não implementado |
| Agregações seguras e snapshots públicos | Não implementado |

## Dependências e bloqueadores

1. Fechar regras Firestore e isolamento multi-arena; a branch ainda contém regras abertas.
2. A callable `submitMatchResult` agora processa resultado, XP e MMR em transação no backend e registra `processedMatchResults/{matchId}`; falta validar no Emulator Suite e revisar regras/autorização.
3. Definir identidade global de jogador: o mesmo atleta precisa ser reconhecido entre arenas sem expor identificadores privados.
4. Definir consentimento, visibilidade pública e política específica para menores.
5. Criar agregações/snapshots, índices e testes de integridade.
6. Implementar página pública e seção de configuração no ADM.

## Critérios de aceite

- Um resultado validado altera estatísticas uma única vez.
- O ranking global e o ranking por esporte concordam com os snapshots de referência.
- Uma arena não consegue consultar ou alterar dados privados de outra.
- Visitantes leem somente dados públicos minimizados.
- Um atleta pode sair do ranking público sem apagar seu histórico privado.
- Período, regra, elegibilidade e última atualização ficam visíveis.
- Rankings podem ser pausados e auditados pelo ADM.


## Atualização de implementação — fase backend de resultados

Na branch `feature/battle-lobby-saas-v2`:
- Criada callable `submitMatchResult`, autenticada e restrita ao `ownerUid` da arena associada à partida.
- Resultado, estatísticas gerais e por esporte, XP e MMR são gravados numa única transação.
- `processedMatchResults/{matchId}` e o estado final da partida impedem aplicação duplicada.
- A interface da arena passou a enviar placar para a callable em vez de atualizar diretamente jogadores e partida.
- MMR global e MMR por esporte são calculados separadamente.
- A escolha de melhor jogador fica restrita aos titulares.

**Ainda não pronto para produção:** não há testes de integração no Emulator Suite; as regras Firestore continuam abertas; o fluxo de criação/entrada de jogadores ainda usa escrita direta do cliente; o mecanismo anti-abuso antigo ainda não foi migrado para o servidor; identidade global e consentimento de perfil público continuam pendentes.


## Implementação incremental — identidade e privacidade do atleta

Criado `functions/player-identity.js`:
- `claimPlayerIdentity`: exige usuário autenticado com telefone verificado pelo Firebase Auth; confere o telefone com o cadastro legado; impede que uma conta reivindique outro cadastro; cria vínculo `playerIdentities/{uid}`.
- Cria/atualiza `publicPlayerProfiles/{playerId}` com nome de exibição, categoria autodeclarada e consentimento explícito; visibilidade inicia privada se não houver opt-in.
- `setPlayerProfileVisibility`: permite ao titular alternar perfil público/privado e retirar a categoria da exibição pública.
- Não copia telefone, e-mail ou UID para o perfil público.

Limites conhecidos: a aplicação atual ainda usa senha de arena armazenada em documento e sessão local, e não oferece Firebase Authentication para jogadores. Portanto as callables são infraestrutura preparada, não fluxo completo utilizável ainda. A migração da autenticação da arena e a experiência de login/verificação do atleta continuam bloqueadores. A categoria é autodeclarada e não deve ser inferida; política de menores e consentimento apropriado precisam ser definidos antes de expor rankings segmentados.


## Migração de titularidade das arenas

Criada a callable `claimArenaOwnership` em `functions/arena-ownership.js`:
- Exige autenticação Firebase com telefone verificado.
- Localiza uma arena pelo telefone já cadastrado e valida correspondência.
- Vincula `ownerUid` ao UID autenticado, sem permitir que outra conta reivindique a mesma arena.
- Recusa números duplicados associados a mais de uma arena.

**Ainda falta:** implementar no navegador o fluxo Firebase Phone Auth/SMS e a verificação reCAPTCHA, orientar a recuperação das contas antigas e retirar o login por senha local depois de validar a migração. As arenas existentes ainda não possuem `ownerUid`, portanto `submitMatchResult` só ficará operacional após a reivindicação de titularidade.


## Implementação — autenticação e ingresso de jogadores (continuação)

Na branch `feature/battle-lobby-saas-v2`:
- O login de arena usa Firebase Phone Auth com SMS e reCAPTCHA; a primeira migração exige também a senha legada já cadastrada, sem consultar essa senha pelo navegador.
- `claimArenaOwnership` normaliza telefone brasileiro, valida o segredo legado na primeira reivindicação e grava `ownerUid`.
- `getOwnedArena` devolve somente a arena vinculada ao UID autenticado e omite o campo de senha.
- Novos cadastros usam `registerArena` no backend, com telefone verificado; não gravam senha no documento.
- A entrada de atletas no lobby usa SMS e a callable `joinMatchAsPlayer`; o backend procura/reutiliza perfis legados pelo telefone verificado, cria um índice privado com hash do telefone e impede duplicidade de entrada.
- O telefone não é incluído nas novas entradas da escalação pública da partida.
- A UI aguarda a restauração de sessão do Firebase Auth antes de tentar recuperar a arena.

**Pendências críticas:** ainda há fluxos antigos de criação/edição de partidas, quadras, esportes, jogadores e leitura de dados usando acesso direto do navegador. As regras Firestore continuam abertas para as coleções antigas. Não aplicar regras restritivas em produção até migrar esses fluxos para funções autorizadas e validar o lobby público com projeções públicas. Configurar Firebase Phone Auth, domínio autorizado e política de SMS apenas para regiões necessárias (Brasil), e testar com números fictícios no ambiente de desenvolvimento.


## Operação migrada para o backend — nova etapa

- `createArenaMatch`: cria partida, capitão e índice privado de telefone no servidor; valida que esporte e quadra pertencem à arena autenticada; mantém telefone do capitão em `matchPrivate`, não no documento público.
- `joinMatchAsPlayer`: atualiza a escalação em transação, evita duplicidade por jogador/partida e mantém telefone fora do roster público.
- `updateOwnedArenaConfig`: atualiza somente listas permitidas de quadras, esportes, espaços e produtos, sempre pela titularidade autenticada.
- `listOwnedArenaMatches`: fornece ao painel da arena partidas vinculadas ao UID autenticado.
- `publicMatches/{token}`: projeção minimizada para convites públicos, somente leitura no cliente; criação e atualizações são feitas por Cloud Functions. Mantido fallback temporário para convites legados sem projeção.
- `submitMatchResult`: sincroniza placar, XP/MMR e projeção pública na mesma transação.

A inspeção estática atual encontrou zero chamadas diretas de `addDoc`, `setDoc` ou `updateDoc` no `js/app.js`. Isso não significa que todas as leituras estejam migradas: o fallback de convites legados e a tela de ranking ainda dependem de leituras diretas. As regras das coleções antigas continuam abertas e precisam ser fechadas após migração e testes.


## Rankings e painel — integração adicional

- `getArenaPlayerRanking`: ranking do painel passa a ser calculado no backend e inclui apenas atletas com perfil explicitamente público; usa XP e MMR e permite filtro por esporte.
- `getOwnedMatch`: consulta de detalhes do resultado verifica que a partida pertence à arena autenticada.
- A tela de entrada na partida agora oferece adesão opcional ao ranking público e categoria autodeclarada. Sem marcar o consentimento, o perfil fica privado.
- A tela de ranking não consulta mais diretamente a coleção `players`.

**Ainda não existe a página pública global `/rankings` nem os rankings consolidados de arenas e modalidades.** O ranking atual é a visão de atletas autorizados no painel da arena.


## Vitrine pública — primeira versão preparada

- Criada a página `rankings.html`, com abas de atletas por MMR, XP, modalidade, feminino, masculino, arenas e esportes.
- Criado `js/public-rankings.js`, que lê somente o snapshot público `publicRankings/current`.
- Criada a rotina agendada `refreshPublicRankings`, diária no fuso `America/Sao_Paulo`.
- O snapshot inclui somente jogadores que aceitaram aparecer publicamente; categorias feminina/masculina são autodeclaradas.
- Ranking de arenas e modalidades mede atividade (partidas concluídas e atletas ativos), não qualidade ou avaliação.
- A regra de leitura permite apenas o documento publicado `publicRankings/current`; o cliente não pode gravar snapshots.
- Link para rankings adicionado à página inicial.

**Dependências de publicação:** implantar Cloud Functions e regras após fechar os bloqueadores; ativar Firebase Phone Auth e configurar SMS. A primeira execução agendada gera o snapshot; ainda não existe publicação manual/controle de temporada no ADM.


A página pública também permite filtrar os rankings feminino e masculino por modalidade. A categoria é autodeclarada e não é inferida pelo sistema.


O painel global agora também possui ação manual **Atualizar rankings públicos**, protegida pela callable `rebuildPublicRankings`, que exige a custom claim `platform_admin`. A rotina agendada diária continua ativa como atualização automática.


## Gestão de privacidade pelo atleta

- Criada a página `player-profile.html`, acessível também pelo login do jogador.
- O atleta autentica com SMS, consulta seu perfil vinculado e pode alterar nome público, adesão ao ranking e categoria autodeclarada.
- A retirada do consentimento define o perfil como privado; o histórico de partidas permanece.
- Callables `getMyPlayerProfile` e `setPlayerProfileVisibility` operam somente sobre o perfil vinculado ao UID autenticado.


## Atualização — console global ampliado

Na branch `feature/battle-lobby-saas-v2`:
- O ADM global agora tem abas para **Arenas e catálogo**, **Jogadores** e **Partidas**.
- A lista de arenas mostra quadras, esportes, espaços e produtos/serviços, incluindo preço em centavos convertido para exibição.
- A lista de jogadores mostra perfil público/privado, XP, MMR, partidas e resultados agregados, sem expor telefone ou UID.
- A lista de partidas mostra arena, modalidade, quadra, data/hora, estado, lotação e placar, sem expor telefones dos participantes.
- As listas de jogadores e partidas são paginadas no backend e protegidas pela custom claim `platform_admin`.
- Suspensão/reativação continua auditada e agora é respeitada pelas callables operacionais da arena.

**Limites da versão:** o console permite consultar o inventário global e moderar arenas, mas ainda não oferece edição manual de perfil/estatísticas de atletas, gestão de pagamentos, faturamento, suporte a disputas ou configuração avançada de temporadas e fórmulas de ranking. Essas ações devem ser adicionadas com trilha de auditoria própria, não por edição direta de documentos.
