# Auditoria de prontidão para publicação

**Parecer.** A validação local final foi concluída. A publicação do código em `Romulobass08/fintrack` aguarda autorização. A hospedagem interativa depende das verificações abaixo.

## Evidências

- O proprietário confirmou visualmente os dois gráficos do Chart.js no navegador. As verificações anteriores com MySQL local estão registradas na [revisão final](FINAL-REVIEW.md).
- Na validação final informada pelo proprietário, os 17 testes passaram e o build foi concluído em 2,17 segundos. A suíte com MySQL real confirmou a preservação do patrimônio e o isolamento no cenário concorrente testado. O contêiner e a rede temporários foram removidos.
- O build do frontend e da API foi aprovado e produziu o arquivo de avisos das bibliotecas de gráficos. A configuração dos serviços de integração foi aceita pelo Compose.
- Foram examinados 68 arquivos publicáveis na auditoria inicial. A busca por chaves privadas, tokens conhecidos, JWTs e credenciais embutidas em URLs não encontrou indicadores. Cinco literais assinalados estavam em testes com dados fictícios. As 11 regras verificadas protegiam `.env`, variantes locais, certificados e chaves, acessos de teste e outros arquivos de credenciais. `.env.example` permaneceu versionável. A inspeção foi da árvore local, pois o projeto ainda não tinha histórico Git neste workspace.
- Na auditoria inicial, o ambiente automatizado bloqueou 7 testes HTTP no loopback e o acesso ao motor Docker. A validação final do proprietário cobre essas verificações no ambiente local.

## Bloqueios obrigatórios

| Bloqueio | Condição para avançar |
| --- | --- |
| TiDB Cloud sem homologação | Em instância autorizada, comprovar TLS com identidade, listagem de rede, menor privilégio e aplicação das migrações. Confirmar `CHECK` ativo e executado, integridade das FKs, transações pessimistas, rollback e reenvio concorrente. |
| Roteamento público sem verificação | Confirmar o caminho Vercel → Render com HTTPS, origem, cookie, renovação e ausência de cache. Validar limites por cliente e a cadeia de proxy, incluindo a rota direta ao Render, antes de confiar em endereços encaminhados. |
| Acesso e dados de demonstração | Aprovar a forma de exposição e o público. A primeira publicação pode usar capturas e dados estáticos fictícios. Para acesso interativo, preparar dados independentes e contas com acesso restrito, com o cadastro público desativado até a política de admissão estar definida. |
| Repositório remoto e orçamento | Autorizar a visibilidade, conferir os arquivos selecionados e o histórico, ativar proteção contra segredos quando disponível e verificar a elegibilidade dos planos sem cadastro de pagamento ou consumo excedente. |

## Segurança e integridade revisadas

- Com `NODE_ENV=production`, a API exige origens HTTPS, cookie Secure, perfil `tidb` e hostname oficial do TiDB Cloud. O driver exige CA confiável, verificação de hostname e TLS 1.2 ou superior antes de conectar. O deploy deve definir o ambiente de produção explicitamente. Cadastro público vem desligado nesse ambiente.
- Cookies de renovação usam HttpOnly e SameSite Strict, com escopo `/api/auth`. O JWT usa HS256, emissor e audiência específicos, validade de 10 minutos e verificação da sessão no banco. O Helmet continua ativo e as respostas da API usam `Cache-Control: no-store`. O CORS em produção permite a origem configurada do frontend, e as rotas de escrita verificam a origem.
- O rate limit global é de 120 requisições por minuto por chave, e cadastro e login compartilham 20 tentativas por 15 minutos. O armazenamento do limite é em memória. Um proxy mal configurado pode agrupar vários visitantes na mesma chave ou aceitar endereço informado pelo cliente. Não ampliar a confiança por contagem de saltos sem conferir a topologia real.
- A transferência grava as duas pontas em um lançamento, com contas do mesmo proprietário bloqueadas durante a transação. A chave única por usuário protege o mesmo identificador de reenvio. Duas transferências com referências diferentes são operações distintas. A interface mantém a referência durante a mesma tentativa, e o backend não deduplica comandos iniciados novamente após recarregar a página.
- A edição simultânea usa a última gravação bem-sucedida. A listagem e o painel fazem consultas separadas e podem refletir instantes ligeiramente diferentes durante escritas concorrentes. O teste preparado compara saldos DECIMAL e patrimônio total, testa direções opostas em paralelo e verifica a rejeição de escrita para outro usuário.

## Limites e custos

| Serviço | Condição para orçamento zero |
| --- | --- |
| GitHub Free | Usar repositório padrão. A detecção de segredos está disponível em repositórios públicos. Caso seja adicionado CI em repositório privado, a cota Free inclui 2.000 minutos mensais em runners padrão e 500 MB para artefatos. Runners maiores ou consumo adicional podem gerar custo. [GitHub Security](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/detect-secret-leaks/enable-secret-scanning) · [Faturamento do Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) |
| Vercel Hobby | Limitado a uso pessoal ou não comercial conforme os termos. O plano informa 100 GB de Fast Data Transfer, 10 GB de Fast Origin Transfer e 1 milhão de requisições CDN incluídos. Confira o enquadramento de um portfólio profissional, especialmente se promover serviços pagos. [Hobby](https://vercel.com/docs/plans/hobby) · [Termos](https://vercel.com/legal/terms) |
| Render Free | Até 750 horas mensais por workspace, suspensão após 15 minutos ocioso e partida a frio. Franquias de tráfego de saída e de build são separadas. Sem meio de pagamento, atingir certos limites pode suspender serviços ou novos builds. Trate como demonstração, sem promessa de disponibilidade. [Render Free](https://render.com/docs/free) |
| TiDB Cloud Starter | Até cinco instâncias MySQL compatíveis gratuitas por organização por padrão. A franquia indicada é 5 GiB de armazenamento em linhas e 50 milhões de RUs mensais por instância elegível. O serviço limita operações ou novas conexões ao esgotar as cotas se o faturamento por consumo estiver desligado. [Plano Starter](https://docs.pingcap.com/tidbcloud/select-cluster-tier/) · [Limitações](https://docs.pingcap.com/tidbcloud/serverless-limitations/) |

## Melhorias opcionais

- Automatizar CI com um MySQL descartável e análise de dependências. Conferir o orçamento do GitHub Actions antes de habilitar runners ou artefatos adicionais.
- Adotar limitador compartilhado se houver mais de uma instância, e considerar resposta que não revele a existência de e-mail antes de habilitar o cadastro público.
- Medir contenção no MySQL e no TiDB. Se necessário, adicionar revisão otimista para edições e repetição limitada de transações abortadas por deadlock, mantendo a referência original.
- Adicionar uma política CSP ao frontend inicialmente em modo de relatório e revisar alertas antes de torná-la obrigatória.
