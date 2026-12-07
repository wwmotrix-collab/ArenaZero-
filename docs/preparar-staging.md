# Preparação do ambiente Firebase Staging — Arena Zerø

## Decisão de segurança

O projeto atualmente gravado em `js/firebase-config.js` é `arenazero-2a0fd`. Ele não está identificado como staging e **não deve receber esta implantação de validação**.

O seed de demonstração também recusa esse ID: ele exige que o ID do projeto contenha `demo`, `test` ou `staging`. Não remova essa proteção.

## 1. Criar um projeto separado

No Firebase Console, crie um projeto novo com um ID que contenha `staging`, por exemplo:

- `arenazero-staging-SEU-SUFIXO`

O ID precisa estar disponível globalmente. Não reutilize `arenazero-2a0fd`.

Ative no projeto novo:
- Cloud Firestore (modo de produção; as regras deste repositório serão implantadas)
- Authentication com o provedor Telefone, inicialmente apenas com números de teste
- Cloud Functions e o plano de faturamento exigido pelo Firebase
- Hosting

Não habilite envio de SMS real para testes iniciais. Cadastre números de teste no Firebase Authentication.

## 2. Preparar o repositório local

Na raiz do repositório, substitua o ID do projeto em `js/firebase-config.js` pelos valores da aplicação Web criada dentro do projeto staging. Copie os valores exatamente do Firebase Console; não reutilize a configuração web de produção.

Depois, no terminal:

```bash
firebase login
firebase projects:list
firebase use --add
```

Selecione o projeto cujo ID contém `staging` e dê ao alias o nome `staging`.

Confirme antes de qualquer deploy:

```bash
firebase use
```

A saída precisa mostrar o projeto staging. Se mostrar `arenazero-2a0fd`, pare.

## 3. Validar antes de publicar

```bash
npm install
npm run test:rules
npm install --prefix functions
npm --prefix functions run lint
```

A suíte de regras usa o projeto emulado `demo-arena-zero-rules`; não precisa acessar produção.

## 4. Implantar somente no staging

Somente depois de confirmar o projeto ativo:

```bash
firebase deploy --only firestore:rules,firestore:indexes,functions,hosting --project staging
```

Se o alias `staging` não estiver configurado, use o ID exato do projeto novo no argumento `--project`.

## 5. Criar a massa fictícia

Configure Application Default Credentials para uma conta autorizada no projeto staging. Em seguida, na raiz:

```bash
ARENAZERO_SEED_CONFIRM=YES \
GCLOUD_PROJECT=SEU-ID-COM-STAGING \
node scripts/seed-demo-data.js
```

O script cria 10 arenas, 60 atletas e 30 partidas fictícias. Não cria contas de autenticação. Os documentos usam IDs determinísticos e a marca `demoData: true`.

## 6. Verificações funcionais obrigatórias

Antes de considerar o PR pronto para merge, validar no staging:
- cadastro e autenticação por telefone de teste;
- criação e ingresso em partidas;
- convite público sanitizado e bloqueio de convites legados;
- concorrência/duplicidade de ingresso;
- cancelamento e lançamento de resultado;
- XP/MMR idempotentes;
- rankings públicos e filtros por esporte/categoria;
- suspensão e reativação de arena pelo ADM;
- permissões do painel global com conta de teste autorizada;
- logs e erros das Cloud Functions.

Executar no ADM **Sanitizar convites antigos** antes de testar/publicar links públicos.

## 7. Critério para merge

O PR #4 permanece em rascunho até:
1. Actions da última revisão verdes;
2. implantação e testes acima concluídos no staging;
3. revisão das autorizações das Cloud Functions/Admin SDK;
4. confirmação de que a configuração web aponta para staging durante a validação.

**Não fazer deploy de staging usando o projeto `arenazero-2a0fd` e não mesclar antes dessas verificações.**
