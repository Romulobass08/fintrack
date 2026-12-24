# Autenticação

O cadastro usa bcrypt. No login, a API cria uma sessão, emite JWT curto e envia o token de renovação em cookie HttpOnly. A rotação grava o novo hash e mantém o anterior autorizado para logout da própria sessão. O middleware valida o JWT e consulta se a sessão permanece ativa.

Exercício. Entre, recarregue e acompanhe a renovação. Encerre a sessão em outra aba e confira que as chamadas protegidas da primeira são rejeitadas.
