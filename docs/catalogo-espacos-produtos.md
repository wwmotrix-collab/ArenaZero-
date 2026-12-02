# Catálogo da Arena — espaços e produtos

## Espaços
Cada arena poderá cadastrar espaços além das quadras:
- quadra/campo;
- salão/eventos;
- churrasqueira;
- bar/lancheria;
- estacionamento;
- vestiário;
- área kids;
- outro.

Campos: `id`, `name`, `type`, `description`, `capacity`, `price`, `active`, `photos`, `createdAt`, `updatedAt`.

## Produtos e serviços
Campos: `id`, `name`, `category`, `description`, `price`, `unit`, `available`, `active`, `createdAt`, `updatedAt`.

O catálogo pertence à arena. O MVP pode manter `spaces[]` e `products[]` dentro do documento da arena para compatibilidade com a estrutura atual. Antes de crescer, migrar para subcoleções para evitar limite de tamanho do documento e facilitar consultas.

Valores monetários devem ser armazenados em centavos inteiros (ex.: R$ 12,50 = 1250), com moeda BRL explícita. Nunca usar float para somas financeiras.
