<div align="center">

# RavenDB — n8n Community Node

[🇺🇸 English](README.md) · **🇧🇷 Português (Brasil)**

Um **n8n community node para o RavenDB** que permite aos seus workflows ler,
escrever e consultar documentos em um banco RavenDB — incluindo suporte a um
**cluster RavenDB protegido por mTLS (certificado de cliente)**.

[![CI](https://img.shields.io/github/actions/workflow/status/ravendb/n8n-nodes-ravendb/ci.yml?branch=main&label=CI)](.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![RavenDB](https://img.shields.io/badge/RavenDB-REST%20API-b3131e)](https://ravendb.net)

</div>

Ele existe para que um workflow do [n8n](https://n8n.io) possa conversar com um
banco [RavenDB](https://ravendb.net) real — buscar, criar/atualizar e apagar
documentos por ID, e rodar consultas [RQL](https://docs.ravendb.net/client-api/session/querying/what-is-rql)
— usando a própria API REST documentada do RavenDB, sem depender do SDK oficial
`ravendb` e, quando a instância exige, com suporte completo à **autenticação
por certificado de cliente (mTLS)**.

> **Mantido pela RavenDB.** Criado originalmente por [Lucas R. Tavares](https://github.com/leadsoftlucas) (Sales Engineer / Solution Architect). Experimental: em revisão pela Engenharia; ainda sem cobertura de suporte oficial.

## Status e instalação

**Status: versão inicial (0.1.0), ainda não publicada no npm.** Ela não pode
ser instalada pela interface do n8n (Settings > Community Nodes) até ser
publicada. Para testar hoje, instale a partir do código-fonte em um n8n
self-hosted:

```bash
git clone https://github.com/ravendb/n8n-nodes-ravendb.git
cd n8n-nodes-ravendb
npm ci
npm run build          # compila para ./dist
npm run dev            # opcional: sobe um n8n local com este node carregado
```

Para carregá-lo em um n8n self-hosted já existente, copie ou crie um link do
projeto na pasta de extensões customizadas do n8n (`~/.n8n/custom`) e
reinicie o n8n.

## O que ele faz

O node **RavenDB** expõe dois recursos:

| Recurso  | Operação         | O que faz | Chamada REST |
| -------- | ---------------- | --------- | ------------ |
| Document | Get              | Carrega um documento pelo ID | `GET /databases/{db}/docs?id=...` |
| Document | Create           | Grava um documento novo; falha se o ID já existir. Deixe o ID vazio para o RavenDB gerar um | `POST /databases/{db}/bulk_docs` |
| Document | Create or Update | Grava um documento pelo ID, substituindo-o se já existir | `POST /databases/{db}/bulk_docs` |
| Document | Patch            | Altera parte de um documento com um script de patch em JavaScript | `POST /databases/{db}/bulk_docs` |
| Document | Delete           | Exclui um documento pelo ID | `POST /databases/{db}/bulk_docs` |
| Query    | Run Query        | Executa uma consulta RQL; cada resultado vira um item | `POST /databases/{db}/queries` |

Escolha o **Database** numa lista ou digite o nome, então uma única credencial
(um servidor ou cluster RavenDB) pode trabalhar com qualquer quantidade de
bancos no mesmo workflow.

**Create** e **Create or Update** precisam de uma **Collection**: escolha-a, ou
defina `@collection` em `@metadata` nos dados do documento. A escolhida
prevalece e é gravada no `@metadata` do documento. Sem collection, o RavenDB
colocaria o documento em `@empty`, onde consultas numa collection nunca o
encontram, então o node o recusa.

### Muitos itens, poucas requisições

O node não envia uma requisição por item de entrada:

- **Get** carrega até 100 IDs por requisição.
- **Create**, **Create or Update**, **Patch** e **Delete** enviam seus itens em
  uma requisição em lote por banco, com até **Batch Size** itens (padrão 1000).
  Um lote é uma transação: se um item falhar, por exemplo numa verificação de
  change vector, nenhum item daquele lote é gravado.
  - Com **Continue On Fail**, o node reenvia os itens desse lote um a um, então
    só os itens que realmente falham recebem um erro e os demais são gravados.
  - Com **Stop Workflow**, o erro aponta o item que o RavenDB rejeitou. Lotes
    enviados antes do que falhou continuam gravados, então executar o workflow
    de novo os envia outra vez: use **Create or Update** ou um change vector se
    isso importar.

### Saída das gravações e concorrência otimista

As operações de gravação emitem um item por item de entrada:

| Operação                  | Saída |
| ------------------------- | ----- |
| Create / Create or Update | `id`, `changeVector`, `collection`, `lastModified` |
| Patch                     | `id`, `status` (`Patched`, `Created`, `NotModified` ou `DocumentDoesNotExist`), e `changeVector` e `lastModified` quando o documento foi gravado |
| Delete                    | `id`, `deleted` (`false` se o documento não existia) |

**Create or Update**, **Patch** e **Delete** aceitam um **Change Vector**
opcional. A gravação só acontece se o documento ainda tiver esse change
vector, então uma alteração feita por outra pessoa depois da sua leitura não é
sobrescrita. Use o `@metadata.@change-vector` retornado por um **Get**, ou o
`changeVector` retornado por uma gravação anterior.

### Resultados de consulta e paginação

**Run Query** retorna até **Limit** resultados (padrão 50), ou todos os
resultados quando **Return All** está ativo. Ele os busca em páginas de 1.024
acrescentando `limit $n8nSkip, $n8nTake` numa nova linha depois da sua
consulta, então o RavenDB nunca precisa enviar uma collection inteira numa
única resposta. As páginas levam em conta os resultados que o RavenDB pula em
`select distinct` e `filter`, então nada se repete nem se perde.

Se a sua consulta já tiver uma cláusula `limit`, o node a envia sem mudanças
numa única requisição e ainda para em **Limit**. Ative **Wait For Non-Stale
Results** para o RavenDB esperar o índice alcançar as gravações recentes.

### Usando o node como ferramenta do AI Agent

O node pode ser adicionado como ferramenta do AI Agent da n8n. Duas proteções
evitam que um agente altere dados que você não pretendia:

- **Delete** e **Patch** ficam desativados quando o node roda como ferramenta,
  até você ativar **Allow From AI Agent** nessa ferramenta. Workflows comuns
  não são afetados.
- **Patch Script** e **Script If Missing** não podem vir de `$fromAI`: o script
  é escrito no workflow, e o agente só pode preencher **Script Parameters**.

Antes de permitir que um agente exclua ou altere documentos, considere a
revisão humana da n8n para chamadas de ferramenta, para que uma pessoa aprove
cada alteração.

## Por que não usar o SDK `ravendb`

As regras de verificação de community nodes da n8n exigem **zero dependências
de runtime** além de `devDependencies`. O pacote npm oficial
[`ravendb`](https://www.npmjs.com/package/ravendb) é um cliente completo com
sua própria árvore de dependências, então este node chama diretamente a
[API REST](https://docs.ravendb.net) do RavenDB, através do próprio cliente
HTTP embutido da n8n (`this.helpers.httpRequestWithAuthentication`).

## Credenciais

Crie uma credencial **RavenDB API** com:

| Campo                            | Obrigatório                | Descrição |
| -------------------------------- | -------------------------- | --------- |
| Server URLs                      | Sim                        | Uma URL de servidor RavenDB por linha, ex.: `https://a.ravendb.cluster:8080` |
| Authenticate With Mutual TLS     | Não (desligado por padrão) | Ative para uma instância RavenDB protegida por certificado de cliente (mTLS) |
| Certificate Format               | Se o mTLS estiver ativo    | **PEM** (certificado e chave como texto) ou **PFX (Base64)** (o arquivo `.pfx` que o RavenDB emite) |
| CA Certificate                   | Não                        | Certificado CA em PEM, se o servidor não for assinado por uma CA pública |
| Client Certificate               | Formato PEM                | Certificado de cliente X.509 em PEM, emitido pelo cluster RavenDB |
| Client Private Key               | Formato PEM                | Chave privada em PEM, correspondente ao certificado de cliente |
| Client Certificate (PFX, Base64) | Formato PFX                | O arquivo `.pfx` do cliente, codificado em Base64 |
| Passphrase                       | Não                        | Senha da chave privada ou do arquivo `.pfx`, se houver |

Certificados e chaves são colados **direto na credencial** como texto — nunca
como caminho de arquivo ou referência a variável de ambiente. Veja a seção
**Avançado: configuração de mTLS** abaixo para entender o porquê, e como
extrair esses valores de um cluster RavenDB.

Com várias URLs de servidor, o node as tenta em ordem. Ele passa para a
próxima URL quando um servidor recusa a conexão, não pode ser resolvido,
esgota o tempo limite, reinicia a conexão ou responde `503`, e continua usando
a URL que respondeu pelo resto da execução.

O botão **Test** da credencial lista os bancos em cada URL de servidor com o
certificado de cliente anexado, então um certificado errado, desconhecido ou
ausente faz o teste falhar com uma explicação para cada URL.

## Início rápido

1. Adicione uma credencial **RavenDB API** com a URL ou as URLs do seu servidor.
2. Adicione um node **RavenDB**, escolha **Document → Get**, selecione o
   **Database** e preencha o **Document ID**.
3. Execute o node — o JSON do documento volta como saída do item.
   (Em **Query**, cada linha de resultado é emitida como um item separado.)

<details>
<summary>Exemplo: consultando com RQL</summary>

- Resource: `Query`
- Operation: `Run Query`
- Database: `Northwind`
- RQL Query:
  ```
  from "Orders" where Company = $company
  ```
- Query Parameters:
  ```json
  { "company": "companies/1-A" }
  ```

Isso espelha o próprio endpoint de consulta documentado do RavenDB:
`POST /databases/Northwind/queries` com corpo `{"Query": "...", "QueryParameters": {...}}`.
Veja a [documentação de RQL do RavenDB](https://docs.ravendb.net/client-api/session/querying/what-is-rql)
para a sintaxe de consultas.

</details>

<details>
<summary>Avançado: configuração de mTLS</summary>

### Por que não dá para reaproveitar a credencial nativa "SSL Certificate" da n8n

Isso foi confirmado pela própria n8n em uma
[thread no fórum da comunidade](https://community.n8n.io/t/custom-node-with-client-certificate-mtls-authentication/313155):
não existe forma suportada de um community node reaproveitar o tipo de
credencial nativo SSL Certificate da n8n. Este node, em vez disso, traz seu
próprio tipo de credencial **RavenDB API**, com campos dedicados de
CA/certificado de cliente/chave privada/senha (veja [Credenciais](#credenciais)
acima), e monta o equivalente a um `https.Agent` do Node.js (via a opção
`agentOptions` da própria n8n) a partir desses valores, no momento da
requisição — sem biblioteca externa, sem acesso ao sistema de arquivos.

### O que foi verificado e a versão mínima da n8n

A suíte de testes (veja [Rodando os testes](#rodando-os-testes)) executa o node
empacotado dentro de instâncias reais da n8n, contra um servidor RavenDB 7.2
protegido por uma CA privada, um certificado de servidor e um certificado de
cliente separado. Na **n8n 2.19.0** e na **3.4.2**:

- Get / Create or Update / Delete / Query funcionam via mTLS, com uma chave
  PEM, uma chave PEM protegida por senha ou um `.pfx` em Base64 com senha.
- Com a primeira URL de servidor inacessível, o node usa a segunda.
- O botão **Test** da credencial passa para um certificado confiável e falha,
  com uma explicação, para um certificado desconhecido, um certificado da CA
  ausente ou uma URL inacessível.
- Um certificado que o servidor não conhece falha com "RavenDB does not
  recognize the client certificate".

Na **n8n 2.18.0** os workflows falham. Versões da n8n anteriores à 2.19
descartam `agentOptions` quando um node envia uma requisição, então nem o
certificado de cliente nem o certificado da CA chegam à conexão TLS. O node
informa isso como "Upgrade n8n to 2.19 or later". O botão **Test** da credencial
ainda passa na 2.18.0, porque a n8n envia testes de credencial por outro caminho
de requisição que mantém `agentOptions`. Use n8n 2.19 ou superior para mTLS.

### Por que texto PEM, nunca um caminho de arquivo

A verificação de community nodes proíbe explicitamente ler credenciais do
sistema de arquivos ou de variáveis de ambiente em tempo de execução — uma
credencial precisa ser autocontida no que o usuário cola na interface da n8n.
É por isso que cada campo de certificado/chave acima é texto PEM puro
(`-----BEGIN CERTIFICATE-----…`), nunca um caminho como
`/etc/ravendb/certs/client.pem`.

### Levando o certificado de cliente do seu RavenDB para a credencial

Se o seu cluster RavenDB emitiu um pacote de certificado de cliente
`.pfx`/`.p12` (a saída padrão do assistente de configuração do RavenDB), cole-o
em Base64 ou extraia as partes PEM.

**PFX (Base64):** defina **Certificate Format** como **PFX (Base64)** e cole a
saída de um destes comandos, mais a senha do `.pfx` em **Passphrase**:

```bash
base64 -w0 client.pfx
```

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('client.pfx'))
```

**PEM:** extraia as partes com o OpenSSL:

```bash
# Certificado de cliente
openssl pkcs12 -in client.pfx -clcerts -nokeys -out client-cert.pem

# Chave privada (adicione -nodes para não proteger a chave extraída com senha,
# ou omita e use a senha que você definiu no campo "Passphrase")
openssl pkcs12 -in client.pfx -nocerts -out client-key.pem

# Certificado da CA, se o seu cluster usa uma CA privada
openssl pkcs12 -in client.pfx -cacerts -nokeys -chain -out ca-cert.pem
```

Cole o conteúdo de cada arquivo `.pem` resultante no campo de credencial
correspondente.

</details>

<details>
<summary>Solução de problemas</summary>

- **"Upgrade n8n to 2.19 or later".** Versões da n8n anteriores à 2.19
  descartam os certificados de cliente e da CA quando um node envia uma
  requisição, então o RavenDB nunca os recebe. Nessas versões o botão **Test**
  da credencial ainda pode passar, porque usa outro caminho de requisição que
  os mantém.
- **"Document ... does not exist".** Confira o **Document ID**, ou ative
  **Return Empty Item If Missing** para receber um item vazio.
- **"Database '...' does not exist".** Confira o **Database**.
- **Números ordenados como texto (1, 10, 100, 2...).** Informe o tipo na
  consulta, por exemplo `order by Total as long` ou `order by Price as double`.
- **"Changing '...' from 'A' to 'B' via update is not supported".** O RavenDB
  não move um documento existente para outra collection. Exclua-o e crie-o de
  novo.
- **"RavenDB does not recognize the client certificate".** O certificado não
  foi emitido por este cluster nem está registrado nele. Registre-o no RavenDB
  Studio (`Manage Server → Certificates`) ou use um emitido pelo cluster.
- **Erro 403 em um banco.** O certificado de cliente não está autorizado para
  aquele banco ou operação - confira as permissões do certificado no RavenDB
  Studio (`Manage Server → Certificates`).
- **Erros de conexão contra um servidor sem segurança (`http://`).**
  "Authenticate With Mutual TLS" só se aplica a URLs `https://` - deixe
  desligado para uma instância de desenvolvimento HTTP simples.

</details>

## Requisitos

- n8n 2.19 ou superior (community nodes API version 1). Versões anteriores
  descartam o certificado de cliente, e o mTLS falha.
- Um servidor ou cluster RavenDB acessível - veja o
  [guia de containers/Docker do RavenDB](https://docs.ravendb.net/7.2/start/containers/general-guide)
  ou [docs.ravendb.net](https://docs.ravendb.net) para configuração local

## Contribuindo

Issues e pull requests são bem-vindos. Este node foi construído por
[Lucas R. Tavares](https://github.com/leadsoftlucas) com o [Claude Code](https://claude.com/claude-code)
como colaborador de par de programação. Por favor, mantenha as mudanças
alinhadas com os dois recursos descritos acima (Document, Query), em vez de
expandir o escopo sem discutir antes.

### Rodando os testes

- `npm test` roda os testes unitários.
- `npm run test:env:up` gera certificados de teste descartáveis e sobe um
  RavenDB protegido e uma n8n no Docker. `N8N_VERSION` escolhe a imagem da n8n
  (padrão `latest`). Requer Docker, Bash e OpenSSL.
- `npm run test:contract` verifica, contra esse RavenDB, os endpoints REST do
  RavenDB dos quais o node depende.
- `npm run test:e2e` compila o pacote, reinicia a n8n com ele e roda workflows
  que usam o node.
- `npm run test:env:down` remove os containers.

O CI roda todos eles contra a n8n 2.18.0, a 2.19.0 e a n8n mais recente.

## Licença

[MIT](LICENSE) © 2026 RavenDB

## Proveniência

Criado por [Lucas R. Tavares](https://github.com/leadsoftlucas) em `github.com/leadsoftlucas/n8n-nodes-ravendb` e transferido para a organização RavenDB em outubro de 2026, com histórico e autoria preservados. Licença: MIT, copyright da RavenDB.

## Links relacionados

- [Documentação da RavenDB](https://docs.ravendb.net)
- [Referência da API REST do RavenDB](https://docs.ravendb.net/7.2/client-api/rest-api/rest-api-intro)
- [RavenDB Query Language (RQL)](https://docs.ravendb.net/client-api/session/querying/what-is-rql)
- [Documentação de community nodes da n8n](https://docs.n8n.io/integrations/creating-nodes/)
- [Diretrizes de verificação de community nodes da n8n](https://docs.n8n.io/integrations/creating-nodes/build/reference/verification-guidelines/)
