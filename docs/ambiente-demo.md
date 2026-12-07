# Ambiente de demonstração — Arena Zerø

O script `scripts/seed-demo-data.js` cria uma massa fictícia no Firestore para validar telas, rankings, painel administrativo, catálogo e lobby.

## O que é criado

- 10 arenas fictícias, com quadras, modalidades, espaços e produtos/serviços.
- 60 jogadores fictícios, com XP, MMR, estatísticas gerais e por esporte.
- 30 partidas de demonstração: partidas finalizadas e partidas abertas para visualizar o lobby.
- Perfis públicos de demonstração e projeções públicas sanitizadas dos convites.

Todos os documentos usam IDs determinísticos e o campo `demoData: true`. Reexecutar o script atualiza os mesmos registros, sem duplicar a massa.

## Pré-requisitos

1. Use um projeto Firebase separado, de teste ou staging. **Nunca use produção.**
2. Instale as dependências do backend: `npm install --prefix functions`.
3. Configure Application Default Credentials com uma conta de serviço autorizada no projeto ou execute `gcloud auth application-default login`.
4. O ID do projeto precisa conter `demo`, `test` ou `staging`. O script recusa outros IDs.

## Inserir ou atualizar os dados

Na raiz do repositório:

```bash
ARENAZERO_SEED_CONFIRM=YES \
GCLOUD_PROJECT=arena-zero-staging \
node scripts/seed-demo-data.js
```

Se estiver usando uma chave de conta de serviço, configure também `GOOGLE_APPLICATION_CREDENTIALS` com o caminho do arquivo JSON. Não envie essa chave ao GitHub.

## Atualizar os rankings

Depois da carga, entre no painel de administração global e use **Atualizar rankings públicos**. O snapshot público é gerado pela callable protegida por `platform_admin`.

## Remover a massa

O modo de remoção apaga somente os IDs determinísticos gerados por este script, nas coleções que ele popula:

```bash
ARENAZERO_SEED_CONFIRM=YES \
ARENAZERO_SEED_DELETE=YES \
GCLOUD_PROJECT=arena-zero-staging \
node scripts/seed-demo-data.js
```

## Limites importantes

- O script grava diretamente no Firestore usando Firebase Admin SDK; por isso, as regras do Firestore não substituem a proteção de projeto implementada nele.
- Não cria contas no Firebase Authentication nem telefones reais. Os registros são dados de demonstração para interface, ranking e painel administrativo.
- Os proprietários das arenas são UIDs fictícios; as arenas não poderão autenticar ou administrar partidas como contas reais.
- A massa não é prova de que o fluxo de autenticação/convite por SMS esteja validado. Esse teste exige contas de teste próprias no Firebase Authentication.
- A execução do script é manual. Criar o arquivo no repositório não grava dados no Firebase nem publica funções.
