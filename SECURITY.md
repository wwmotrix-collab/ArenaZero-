# Segurança e preparação para produção — Arena Zerø

## Estado na branch `feature/battle-lobby-saas-v2`

### Firestore
- Negação por padrão para todas as coleções privadas.
- `publicRankings/current` é a única leitura pública de ranking.
- `publicMatches/{token}` só pode ser lido individualmente quando `projectionVersion == 2`.
- Convites antigos sem versão de projeção são negados até serem sanitizados.
- Clientes não podem listar, criar, editar ou excluir documentos públicos ou privados.

### Projeção pública do lobby
A projeção pública inclui somente:
- Nome da arena, modalidade e quadra (campos de exibição).
- Data, horário, status e vagas.
- Nome de exibição, time e papel de cada participante.
- Placar e nome do destaque após a partida.

Não publica:
- UID ou ID permanente do jogador.
- Telefone do capitão ou dos atletas.
- XP, MMR, estatísticas privadas, identificadores de autenticação.
- UID do administrador que lançou o resultado.

As funções de criação, entrada e finalização atualizam a projeção com uma lista permitida de campos. A entrada também exige o token do convite correspondente ao ID da partida e um documento público na versão sanitizada.

### Migração dos convites antigos
Foi adicionada a callable `sanitizePublicMatchProjections`, exclusiva ao `platform_admin`. O botão **Sanitizar convites antigos** no painel global executa a migração em lotes de até 50 documentos:
- Recria cada projeção usando a partida privada como fonte.
- Remove campos antigos não permitidos.
- Exclui projeções órfãs sem partida correspondente.
- Usa paginação para não exceder o limite de gravações por lote.

Antes de liberar a página pública após deploy, o administrador deve executar a sanitização até a conclusão. Convites antigos permanecem bloqueados até isso ocorrer.

### Resultados, XP e MMR
- Resultado só pode ser lançado pelo UID proprietário da arena.
- Partida cancelada ou aberta não aceita resultado; apenas partidas `em_andamento` ou `formada`.
- A chave `processedMatchResults/{matchId}` impede aplicação duplicada.
- Atualização de jogadores, partida, projeção pública e registro de processamento ocorre na mesma transação.

### Administração e suspensão
- A suspensão aplicada pelo administrador global agora é respeitada no backend: arena suspensa não consegue abrir a sessão, criar partidas, alterar configuração, consultar a agenda, cancelar partidas, lançar resultados ou consultar ranking interno.
- A reativação continua exclusiva ao administrador global e gera evento na trilha de auditoria.

### Testes
- `test/firestore.rules.test.mjs` cobre convite sanitizado, convite legado, snapshot público e negação de coleções privadas.
- GitHub Actions executa a suíte com Firestore Emulator.
- `functions/package.json` contém verificação sintática dos módulos backend, incluindo a migração de convites.

## Itens ainda obrigatórios antes de produção
1. Aguardar a execução verde do workflow após as últimas alterações.
2. Executar a migração de convites antigos no projeto Firebase de staging e conferir amostras dos documentos antes de produção.
3. Auditar cada callable que usa Admin SDK; o Admin SDK ignora Security Rules e depende da autorização implementada em cada função.
4. Registrar e testar Firebase App Check no cliente web; depois ativar enforcement nas callables sensíveis. Não ativar enforcement sem o cliente obter tokens válidos.
5. Configurar alertas de orçamento, monitoramento, limites de instâncias e quotas de SMS.
6. Testar Phone Auth, fluxo de recuperação de arena, ingresso concorrente, cancelamento, XP/MMR e ranking em staging.
7. Configurar Storage Rules privadas se anexos/arquivos forem habilitados; não há `storage.rules` configurado nesta branch.

**Não foi feito deploy do Firebase, aplicação de regras em produção nem merge da PR.**
