# Arena Zero — estrutura baseada no Pindura

Esta versão remove o modo demo como fluxo principal e adapta o padrão do Pindura:

Comerciante -> Arena
Cliente -> Capitão/Player
Lançar compra -> Criar partida/reserva
Confirmação por WhatsApp -> Convocação da partida
Caderneta -> Lobby/escalação

## Fluxo implementado

1. Login/criação da Arena.
2. Configuração de quadras.
3. Configuração de esportes com cálculo de players por time, times, reservas e duração.
4. Criação de partida/reserva paga com data, horário, quadra, esporte e capitão.
5. Geração de texto/link WhatsApp para o capitão.
6. Convite abre pelo token `?match=TOKEN`.
7. Player/capitão confirma nome + WhatsApp.
8. Confirmação salva em `participations` no Firestore.
9. Lobby atualiza contador, vagas titulares e reservas.

## Deploy

```bash
firebase use arenazero-2a0fd
firebase deploy --only firestore,hosting
```

## Coleções Firestore

- `arenas`
- `courts`
- `sports`
- `matches`
- `participations`
- `players` e `rankings` reservadas para XP/MMR.


## Evolução SaaS v2 — branch de desenvolvimento

Esta branch acrescenta:
- Lobby em tempo real com tema visual por esporte, animação de entrada e provocações esportivas leves entre equipes.
- Cadastro inicial de espaços/instalações e produtos/serviços por arena.
- Níveis de player calculados a partir do XP real e progresso exibido no ranking.
- Console de administração global em `/admin.html`, protegido por custom claim `platform_admin` e Cloud Functions.
- Documentação da auditoria, arquitetura SaaS, catálogo e ativação do administrador global.

### Documentação
- `docs/auditoria-saas-v2.md`
- `docs/seguranca-e-acesso.md`
- `docs/catalogo-espacos-produtos.md`
- `docs/ativar-admin-global.md`

**Atenção:** esta branch substitui as regras abertas por negação padrão e projeções públicas minimizadas. Isso ainda não significa que o SaaS esteja pronto para produção: as Cloud Functions precisam ser implantadas e testadas em um projeto Firebase de staging, os convites legados precisam ser sanitizados e os fluxos de autenticação, isolamento entre arenas e resultados precisam passar por testes funcionais reais. Não faça deploy em produção nesta etapa.
