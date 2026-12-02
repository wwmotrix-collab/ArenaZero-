# Ativação do administrador global e primeiro deploy de staging

## Estado
A branch `feature/battle-lobby-saas-v2` inclui o painel global, callable functions protegidas pela custom claim `platform_admin`, regras Firestore restritivas e migração de convites públicos legados. Não foi feito deploy no Firebase nem merge.

## O que você precisa confirmar antes de executar
1. O ID do projeto Firebase de **staging** (não presuma que `arenazero-2a0fd` seja staging; esse ID aparece em instruções antigas e pode ser produção).
2. Que você tem permissão de deploy de Hosting, Firestore Rules e Cloud Functions nesse projeto.
3. Que Billing/Blaze está habilitado se as Cloud Functions exigirem esse plano.
4. Que o método de login por e-mail/senha está habilitado no Authentication do staging.

## Preparação manual (no seu computador)
Instale/atualize Firebase CLI e autentique:
```bash
npm install -g firebase-tools
firebase login
firebase projects:list
```
Na pasta local do repositório, confira a branch:
```bash
git checkout feature/battle-lobby-saas-v2
git pull
```
Associe explicitamente o projeto **de staging**:
```bash
firebase use --add
```
Escolha o projeto de staging na lista e dê a ele o alias `staging`. Antes de qualquer deploy, confira:
```bash
firebase use
firebase projects:list
```

## Deploy somente em staging
```bash
firebase deploy --project staging --only firestore:rules,functions,hosting
```
Se o alias `staging` não tiver sido criado, use o ID real de staging no parâmetro `--project`. Não use o projeto de produção nesta etapa.

## Ativar a conta administradora global
1. Crie/valide a conta no Firebase Authentication do projeto staging com e-mail/senha.
2. Copie o UID dessa conta.
3. No terminal, a partir da pasta `functions`, use uma service account local segura, nunca commitada:
```bash
npm install
GOOGLE_APPLICATION_CREDENTIALS="/caminho/seguro/service-account-staging.json" node grant-platform-admin.js UID_DO_ADMIN
```
4. Saia e entre novamente no painel para renovar o token.
5. Abra `https://SEU_HOST_STAGING/admin.html` e confirme acesso.

## Migração de convites antigos
No painel global, abra **Arenas e catálogo** e clique em **Sanitizar convites antigos**. Confirme e aguarde a mensagem final com quantidades verificadas, corrigidas e removidas. Faça isso somente em staging primeiro.
Convites sem partida privada correspondente são removidos da projeção pública. A partida privada não é apagada. Faça backup/export do Firestore antes da migração.

## Testes manuais obrigatórios em staging
- [ ] Login de arena e recuperação de sessão.
- [ ] Criar arena de teste, quadras, esportes, espaços e produtos.
- [ ] Criar partida e abrir convite em janela anônima.
- [ ] Confirmar entrada de jogador, validar token e conferir lobby em dois navegadores.
- [ ] Tentar ler/listar `arenas`, `players` e `matches` diretamente como visitante: deve falhar.
- [ ] Abrir `/rankings.html` e conferir ranking sem telefone/UID.
- [ ] Abrir `/admin.html` com conta comum: acesso deve ser negado.
- [ ] Abrir `/admin.html` com `platform_admin`: conferir arenas, catálogo, jogadores, partidas, suspensão e reativação.
- [ ] Lançar resultado válido; conferir XP/MMR uma vez só.
- [ ] Reenviar o mesmo resultado: não pode duplicar XP.
- [ ] Suspender arena e confirmar que não consegue criar/gerir partidas nem lançar resultado.
- [ ] Conferir logs das Cloud Functions e erros do navegador.

## Não faça ainda
- Não mescle a PR.
- Não implante em produção.
- Não ative App Check enforcement antes de integrar e testar os tokens do App Check no cliente.
- Não apague documentos privados manualmente.
- Não rode a sanitização em produção antes de validar amostras e ter export/backup.

## O que me enviar para continuar
Envie o **ID do projeto Firebase de staging** e, depois do deploy, o resultado do terminal (sem chaves, tokens ou service account). Nunca compartilhe credenciais.