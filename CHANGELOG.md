# Changelog

## Unreleased

- **Run Query** returns up to **Limit** results (default 50) or all of them with **Return All**, fetched in pages of 1,024 through an RQL `limit` clause; pages account for results skipped by `select distinct` and `filter`. A query with its own `limit` is sent unchanged.
- **Run Query** has a **Wait For Non-Stale Results** option.
- With **Continue On Fail**, a rejected batch is sent again one item at a time, so only the items that fail get an error; without it, the error names the item RavenDB rejected.
- As an AI Agent tool, **Delete** and **Patch** need **Allow From AI Agent** turned on, and a patch script cannot come from `$fromAI`.
- **Create** and **Create or Update** require a collection, from the picker or `@metadata.@collection`, instead of storing the document in `@empty` where collection queries never find it.
- Document operations: **Create** (fails if the ID exists; empty ID lets RavenDB generate one from the collection), **Create or Update**, **Patch** (JavaScript patch script with parameters and an optional script for a missing document) and **Delete**. The old **Create or Update** (`put`) operation value is now `upsert`.
- Writes take an optional **Change Vector** for optimistic concurrency and output `id`, `changeVector` and the operation's status.
- Many input items are sent as one `bulk_docs` request per database (up to **Batch Size**, default 1000; each batch is a transaction), and **Get** loads up to 100 IDs per request.
- **Get** has a **Return Empty Item If Missing** option; a missing document is now reported as "Document ... does not exist".
- **Database** and **Collection** pickers list what the server has; **Database Name** is now **Database**.
- Credential: **Server URL** is now **Server URLs** and takes one URL per line; credentials saved with a single URL keep it. The node fails over to the next URL when a server cannot be reached, times out, resets the connection or answers 503.
- Credential: the client certificate can be given as a Base64 `.pfx` (**Certificate Format**); **Private Key Passphrase** is now **Passphrase** and also unlocks the `.pfx`.
- Credential test now lists databases with the client certificate attached, so a wrong, unknown or missing certificate fails the test. It replaces the unauthenticated `/build/version` check, which secured servers answer with 403.
- Errors explain RavenDB's certificate failures and tell users of n8n older than 2.19 to upgrade, instead of a bare 403 or TLS error. RavenDB error messages and exception types are kept.
- Tests: unit tests (Vitest), contract tests for every RavenDB REST endpoint the node uses or will use, and end-to-end tests that run the packaged node in n8n against a secured RavenDB in Docker. CI runs them against n8n 2.19.0 and the latest n8n.
- Verified in full n8n instances: mTLS works on n8n 2.19.0 and 3.4.2 and fails on 2.18.0. README requirements now say n8n 2.19 or later.
- Repository transferred to the RavenDB organization; status banner and URLs updated; license holder RavenDB.
- Document/Query responses are unwrapped (one item per RavenDB result).
- JSON-string parameters are parsed; Database Name and Document ID are validated.
- CI/publish workflows: restored stripped GitHub expressions.
- Verified live against RavenDB 7.2.2 (Docker): Get/Put/Delete/Query unsecured and over mTLS (with and without key passphrase), using n8n's HTTP client from `@n8n/backend-network`; not run in a full n8n instance.
- Documented that mTLS needs n8n-core >= 2.19.0 (older versions drop `agentOptions`).
- README: removed npm badge; documented that the package is not yet on npm.

## 0.1.0 (not yet published to npm)

- Initial version: `RavenDB` node with `Document` (Get, Create or Update,
  Delete) and `Query` (Run Query / RQL) resources.
- `RavenDB API` credential, with optional client-certificate (mTLS)
  authentication.
