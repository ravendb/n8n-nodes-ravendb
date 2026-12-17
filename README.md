<div align="center">

# RavenDB — n8n Community Node

**🇺🇸 English** · [🇧🇷 Português (Brasil)](README.pt-BR.md)

An **n8n community node for RavenDB** that lets your workflows read, write, and
query documents in a RavenDB database — including a **RavenDB cluster secured
with mTLS (client certificate) authentication**.

[![CI](https://img.shields.io/github/actions/workflow/status/ravendb/n8n-nodes-ravendb/ci.yml?branch=main&label=CI)](.github/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![RavenDB](https://img.shields.io/badge/RavenDB-REST%20API-b3131e)](https://ravendb.net)

</div>

It exists so an [n8n](https://n8n.io) workflow can talk to a real
[RavenDB](https://ravendb.net) database — get, create/update, and delete
documents by ID, and run [RQL](https://docs.ravendb.net/client-api/session/querying/what-is-rql)
queries — using RavenDB's own documented REST API, with no dependency on the
official `ravendb` SDK and, when the target instance requires it, full support
for **client-certificate (mTLS) authentication**.

> **Maintained by RavenDB.** Originally created by [Lucas R. Tavares](https://github.com/leadsoftlucas) (Sales Engineer / Solution Architect). Experimental: under review by Engineering; not yet covered by official support.

## Status and installation

**Status: early version (0.1.0), not yet published to npm.** It cannot be
installed from the n8n UI (Settings > Community Nodes) until it is published.
To try it today, install it from source into a self-hosted n8n:

```bash
git clone https://github.com/ravendb/n8n-nodes-ravendb.git
cd n8n-nodes-ravendb
npm ci
npm run build          # compiles to ./dist
npm run dev            # optional: starts a local n8n with this node loaded
```

To load it into an existing self-hosted n8n instead, copy or link the project
into n8n's custom extensions folder (`~/.n8n/custom`, then restart n8n).

## What it does

The **RavenDB** node exposes two resources:

| Resource | Operation        | What it does | REST call |
| -------- | ---------------- | ------------ | --------- |
| Document | Get              | Load a document by ID | `GET /databases/{db}/docs?id=...` |
| Document | Create           | Store a new document; fails if the ID exists. Leave the ID empty to let RavenDB generate one | `POST /databases/{db}/bulk_docs` |
| Document | Create or Update | Store a document by ID, replacing it if it exists | `POST /databases/{db}/bulk_docs` |
| Document | Patch            | Change part of a document with a JavaScript patch script | `POST /databases/{db}/bulk_docs` |
| Document | Delete           | Delete a document by ID | `POST /databases/{db}/bulk_docs` |
| Query    | Run Query        | Run an RQL query; each result becomes an item | `POST /databases/{db}/queries` |

Pick the **Database** from a list or type its name, so a single credential
(one RavenDB server or cluster) can work with any number of databases in the
same workflow.

**Create** and **Create or Update** need a **Collection**: pick it, or set
`@collection` under `@metadata` in the document data. The picked one wins and
is written to the document's `@metadata`. Without a collection, RavenDB would
put the document in `@empty`, where queries on a collection never find it, so
the node refuses it.

### Many items, few requests

The node does not send one request per input item:

- **Get** loads up to 100 IDs per request.
- **Create**, **Create or Update**, **Patch** and **Delete** send their items in
  one batch request per database, up to **Batch Size** items (default 1000).
  A batch is a transaction: if one item fails, for example on a change vector
  check, none of the items in that batch are written.
  - With **Continue On Fail**, the node then sends that batch's items again one
    at a time, so only the items that really fail get an error and the rest
    are written.
  - With **Stop Workflow**, the error names the item RavenDB rejected. Batches
    sent before the failing one stay written, so re-running the workflow sends
    them again: use **Create or Update** or a change vector if that matters.

### Write output and optimistic concurrency

Write operations output one item per input item:

| Operation                 | Output |
| ------------------------- | ------ |
| Create / Create or Update | `id`, `changeVector`, `collection`, `lastModified` |
| Patch                     | `id`, `status` (`Patched`, `Created`, `NotModified` or `DocumentDoesNotExist`), and `changeVector` and `lastModified` when the document was written |
| Delete                    | `id`, `deleted` (`false` if the document did not exist) |

**Create or Update**, **Patch** and **Delete** take an optional
**Change Vector**. The write only happens if the document still has that
change vector, so a change someone else made since you read it is not
overwritten. Use the `@metadata.@change-vector` a **Get** returned, or the
`changeVector` an earlier write returned.

### Query results and paging

**Run Query** returns up to **Limit** results (default 50), or every result
when **Return All** is on. It fetches them in pages of 1,024 by adding
`limit $n8nSkip, $n8nTake` on a new line after your query, so RavenDB never
has to send a whole collection in one response. Pages account for the results
RavenDB skips for `select distinct` and `filter`, so nothing is repeated or
missed.

If your query has its own `limit` clause, the node sends it unchanged in one
request and still stops at **Limit**. Turn on **Wait For Non-Stale Results**
to make RavenDB wait until the index has caught up with recent writes.

### Using the node as an AI Agent tool

The node can be added as a tool for n8n's AI Agent. Two guards keep an agent
from changing data you did not mean it to:

- **Delete** and **Patch** are turned off when the node runs as a tool, until
  you turn on **Allow From AI Agent** on that tool. Ordinary workflows are not
  affected.
- **Patch Script** and **Script If Missing** cannot come from `$fromAI`: the
  script is written in the workflow, and the agent can only fill **Script
  Parameters**.

Before allowing an agent to delete or patch documents, consider n8n's human
review for tool calls, so a person approves each change.

## Why no `ravendb` SDK

n8n's community node verification rules require **zero runtime dependencies**
beyond `devDependencies`. The official [`ravendb`](https://www.npmjs.com/package/ravendb)
npm package is a full client with its own dependency tree, so this node instead
calls RavenDB's plain [REST API](https://docs.ravendb.net) directly, through n8n's
own built-in HTTP client (`this.helpers.httpRequestWithAuthentication`).

## Credentials

Create a **RavenDB API** credential with:

| Field                            | Required         | Description |
| -------------------------------- | ---------------- | ----------- |
| Server URLs                      | Yes              | One RavenDB server URL per line, e.g. `https://a.ravendb.cluster:8080` |
| Authenticate With Mutual TLS     | No (default off) | Turn on for a RavenDB instance secured with client-certificate (mTLS) authentication |
| Certificate Format               | If mTLS is on    | **PEM** (certificate and key as text) or **PFX (Base64)** (the `.pfx` file RavenDB issues) |
| CA Certificate                   | No               | PEM-encoded CA certificate, if the server isn't signed by a public CA |
| Client Certificate               | PEM format       | PEM-encoded X.509 client certificate issued by the RavenDB cluster |
| Client Private Key               | PEM format       | PEM-encoded private key matching the client certificate |
| Client Certificate (PFX, Base64) | PFX format       | The client `.pfx` file, Base64-encoded |
| Passphrase                       | No               | Passphrase for the private key or the `.pfx` file, if it has one |

Certificates and keys are pasted **directly into the credential** as text,
never as a file path or an environment variable reference. See the
**Advanced: mTLS setup** section below for why, and for how to get these
values out of a RavenDB cluster.

With several server URLs, the node tries them in order. It moves to the next
URL when a server refuses the connection, cannot be resolved, times out,
resets the connection, or answers `503`, and keeps using the URL that answered
for the rest of the execution.

The credential's **Test** button lists the databases on every server URL with
the client certificate attached, so a wrong, unknown or missing certificate
fails the test with an explanation for each URL.

## Quick start

1. Add a **RavenDB API** credential with your server's URL or URLs.
2. Add a **RavenDB** node, pick **Document → Get**, choose the **Database** and
   set the **Document ID**.
3. Run the node — the document's JSON comes back as the item's output.
   (For **Query**, each result row is emitted as its own item.)

<details>
<summary>Example: querying with RQL</summary>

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

This mirrors RavenDB's own documented query endpoint:
`POST /databases/Northwind/queries` with body `{"Query": "...", "QueryParameters": {...}}`.
See [RavenDB's RQL documentation](https://docs.ravendb.net/client-api/session/querying/what-is-rql)
for query syntax.

</details>

<details>
<summary>Advanced: mTLS setup</summary>

### Why there's no way to reuse n8n's built-in "SSL Certificate" credential

This was confirmed by n8n itself in a
[community forum thread](https://community.n8n.io/t/custom-node-with-client-certificate-mtls-authentication/313155):
there is no supported way for a community node to reuse n8n's native SSL
Certificate credential type. This node instead ships its own **RavenDB API**
credential type with dedicated CA/client-certificate/private-key/passphrase
fields (see [Credentials](#credentials) above), and builds a Node.js
`https.Agent`-equivalent (via n8n's `agentOptions` request option) from those
values at request time — no external library, no file-system access.

### What has been verified, and the n8n version requirement

The test suite (see [Running the tests](#running-the-tests)) runs the packaged
node inside real n8n instances against a RavenDB 7.2 server secured with a
private CA, a server certificate and a separate client certificate. On
**n8n 2.19.0** and **3.4.2**:

- Get / Create or Update / Delete / Query work over mTLS, with a PEM key, a
  passphrase-protected PEM key, or a Base64 `.pfx` with a passphrase.
- With an unreachable first server URL, the node uses the second one.
- The credential's **Test** button passes for a trusted certificate and fails,
  with an explanation, for an unknown certificate, a missing CA certificate or
  an unreachable URL.
- A certificate the server does not know fails with "RavenDB does not
  recognize the client certificate".

On **n8n 2.18.0** workflows fail. n8n older than 2.19 drops `agentOptions` when
a node sends a request, so neither the client certificate nor the CA
certificate reaches the TLS connection. The node reports this as "Upgrade n8n
to 2.19 or later". The credential's **Test** button still passes on 2.18.0,
because n8n sends credential tests through a different request path that keeps
`agentOptions`. Use n8n 2.19 or newer for mTLS.

### Why PEM text, never a file path

Community node verification explicitly disallows reading credentials from the
file system or environment variables at runtime — a credential must be
self-contained in what the user pastes into n8n's UI. That's why every
certificate/key field above is plain PEM text (`-----BEGIN CERTIFICATE-----…`),
never a path like `/etc/ravendb/certs/client.pem`.

### Getting your RavenDB client certificate into the credential

If your RavenDB cluster issued you a `.pfx`/`.p12` client certificate bundle
(the default RavenDB Setup Wizard output), either paste it as Base64 or
extract the PEM pieces.

**PFX (Base64):** set **Certificate Format** to **PFX (Base64)** and paste the
output of one of these commands, plus the `.pfx` password in **Passphrase**:

```bash
base64 -w0 client.pfx
```

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('client.pfx'))
```

**PEM:** extract the pieces with OpenSSL:

```bash
# Client certificate
openssl pkcs12 -in client.pfx -clcerts -nokeys -out client-cert.pem

# Private key (add -nodes to skip passphrase-protecting the extracted key,
# or omit it and use the passphrase you set in the "Passphrase" field)
openssl pkcs12 -in client.pfx -nocerts -out client-key.pem

# CA certificate, if your cluster uses a private CA
openssl pkcs12 -in client.pfx -cacerts -nokeys -chain -out ca-cert.pem
```

Paste the contents of each resulting `.pem` file into the matching credential
field.

</details>

<details>
<summary>Troubleshooting</summary>

- **"Upgrade n8n to 2.19 or later".** n8n versions older than 2.19 drop the
  client and CA certificates when a node sends a request, so RavenDB never
  sees them. On those versions the credential's **Test** button can still
  pass, because it uses a different request path that keeps them.
- **"Document ... does not exist".** Check the **Document ID**, or turn on
  **Return Empty Item If Missing** to get an empty item instead.
- **"Database '...' does not exist".** Check the **Database**.
- **Numbers sort like text (1, 10, 100, 2...).** Tell RavenDB the type in the
  query, for example `order by Total as long` or `order by Price as double`.
- **"Changing '...' from 'A' to 'B' via update is not supported".** RavenDB
  does not move an existing document to another collection. Delete it and
  create it again.
- **"RavenDB does not recognize the client certificate".** The certificate
  was not issued by this cluster and is not registered in it. Register it in
  RavenDB Studio (`Manage Server → Certificates`) or use one the cluster issued.
- **A 403 error on a database.** The client certificate isn't authorized for
  that database or operation - check the certificate's permissions in RavenDB
  Studio (`Manage Server → Certificates`).
- **Connection errors against an unsecured (`http://`) server.** "Authenticate
  With Mutual TLS" only applies to `https://` server URLs - leave it off for a
  plain HTTP development instance.

</details>

## Requirements

- n8n 2.19 or later (community nodes API version 1). Older versions drop the
  client certificate, so mTLS fails.
- A reachable RavenDB server or cluster - see
  [RavenDB's Docker/container guide](https://docs.ravendb.net/7.2/start/containers/general-guide)
  or [docs.ravendb.net](https://docs.ravendb.net) for local setup

## Contributing

Issues and pull requests are welcome. This node was built by
[Lucas R. Tavares](https://github.com/leadsoftlucas) with [Claude Code](https://claude.com/claude-code)
as a pair-programming collaborator. Please keep changes aligned with the two
resources described above (Document, Query) rather than expanding scope without
discussion first.

### Running the tests

- `npm test` runs the unit tests.
- `npm run test:env:up` generates throwaway test certificates and starts a
  secured RavenDB and n8n in Docker. `N8N_VERSION` picks the n8n image
  (default `latest`). It needs Docker, Bash and OpenSSL.
- `npm run test:contract` checks the RavenDB REST endpoints the node relies on,
  against that RavenDB.
- `npm run test:e2e` builds the package, restarts n8n with it, and runs
  workflows that use the node.
- `npm run test:env:down` removes the containers.

CI runs all of them against n8n 2.18.0, 2.19.0 and the latest n8n.

## License

[MIT](LICENSE) © 2026 RavenDB

## Provenance

Created by [Lucas R. Tavares](https://github.com/leadsoftlucas) at `github.com/leadsoftlucas/n8n-nodes-ravendb` and transferred to the RavenDB organization in October 2026, with history and authorship preserved. License: MIT, copyright held by RavenDB.

## Related links

- [RavenDB documentation](https://docs.ravendb.net)
- [RavenDB REST API reference](https://docs.ravendb.net/7.2/client-api/rest-api/rest-api-intro)
- [RavenDB Query Language (RQL)](https://docs.ravendb.net/client-api/session/querying/what-is-rql)
- [n8n community node documentation](https://docs.n8n.io/integrations/creating-nodes/)
- [n8n community node verification guidelines](https://docs.n8n.io/integrations/creating-nodes/build/reference/verification-guidelines/)
