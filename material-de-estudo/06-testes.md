# Testes automatizados

`npm test` executa a suíte do Node via tsx. Testes HTTP com Supertest usam armazenamento injetado e exigem loopback. Testes de validação chamam Zod diretamente. Testes do armazenamento verificam parâmetros, commit e rollback com um pool simulado.

Valide os bloqueios reais via Docker. Repita a mesma referência na API e confirme que a operação gera um lançamento. Com dados diferentes, a mesma referência deve retornar conflito.
