# Ativação do administrador global

## Pré-requisitos

1. Configurar Firebase Authentication com e-mail/senha para a conta administrativa.
2. Instalar Firebase CLI e autenticar uma conta com permissão de deploy.
3. Garantir que `js/firebase-config.js` aponta para o projeto correto.
4. Não publicar o projeto enquanto `firestore.rules` ainda tiver regras abertas.

## Conceder o papel global

Use o UID da conta administrativa no Firebase Authentication. Em ambiente confiável, com uma service account do projeto:

```bash
cd functions
npm install
GOOGLE_APPLICATION_CREDENTIALS=/caminho/service-account.json node grant-platform-admin.js UID_DO_ADMIN
```

O script preserva outras custom claims existentes e adiciona `platform_admin: true`. Nunca coloque a service account ou credenciais no repositório. Depois da alteração, faça logout e login para renovar o ID token.

## Deploy

```bash
firebase deploy --only functions,hosting
```

A tela global fica em `/admin.html`. Ela usa Firebase Auth e verifica a custom claim; as operações globais são executadas por callable Cloud Functions com verificação da claim no servidor.

## Limitações desta entrega

- O painel apresenta totais globais e as 12 arenas mais recentes, com suspensão/reativação auditada.
- A listagem completa de jogadores, partidas, pagamentos, produtos e relatórios será uma próxima etapa.
- A tela e as Cloud Functions ainda precisam ser testadas no projeto Firebase real.
- A claim global não corrige as regras Firestore abertas. A migração das regras e a separação do lobby público são bloqueadores independentes.
