# Arquitetura

React gerencia a interface e o Context API compartilha a sessão. Axios chama a API Express. Zod valida a entrada e mysql2 envia SQL parametrizado. Siga o formulário `Catalog` em `web/src/management.tsx` até `POST /api/contas` e a consulta `createAccount`.

Se a interface carregar e a API não responder, confirme as portas e o health check. Inspecione os status HTTP no navegador e evite registrar cabeçalhos com tokens.
