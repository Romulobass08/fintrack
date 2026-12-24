# Segurança e isolamento

O usuário vem de `res.locals.user`, preenchido após validar o JWT e consultar a sessão. Edição e exclusão filtram por usuário e id. As chaves estrangeiras compostas impedem vínculos com conta ou categoria de outro usuário. O administrador fictício também fica limitado aos próprios dados financeiros.

Exercício. Use usuários fictícios em dois perfis do navegador e compare as respostas com os mesmos filtros. Rode o teste HTTP para conferir 401, 403 e 404.
