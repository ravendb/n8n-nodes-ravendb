import type { IDataObject } from 'n8n-workflow';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createRavenDbHttp } from '../support/ravenDbHttp';
import { pemCredential } from './credentials';
import { executeWorkflow, importCredential, nodeOutput } from './n8n';
import { n8nSendsClientCertificate } from './version';
import { credentialFixture, ravenDbWorkflow } from './workflows';

const database = inject('database');
const http = createRavenDbHttp(inject('ravendb'));
const credential = credentialFixture('RavenDB e2e query', pemCredential);
const documentCount = 1100;

const queryStep = (parameters: IDataObject) => ({
	name: 'Query',
	parameters: {
		resource: 'query',
		operation: 'run',
		database: { __rl: true, mode: 'list', value: database },
		queryParameters: '{}',
		...parameters,
	},
});

beforeAll(async () => {
	await importCredential(credential);
	await http.send('POST', `/databases/${encodeURIComponent(database)}/bulk_docs`, {
		body: {
			Commands: Array.from({ length: documentCount }, (_, index) => ({
				Type: 'PUT',
				Id: `paging/${String(index).padStart(5, '0')}`,
				Document: { Number: index, '@metadata': { '@collection': 'Paging' } },
			})),
		},
	});
});

afterAll(async () => await http.close());

describe.runIf(n8nSendsClientCertificate)('RavenDB queries in n8n', () => {
	it('returns every result across several pages when Return All is on', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Query return all', credential, [
				queryStep({ query: 'from "Paging" order by id()', returnAll: true }),
			]),
		);

		expect(run.status).toBe('success');
		const numbers = nodeOutput(run, 'Query').map((item) => item.Number);
		expect(numbers).toHaveLength(documentCount);
		expect(new Set(numbers).size).toBe(documentCount);
	});

	it('returns up to Limit results', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Query limit', credential, [
				queryStep({
					query: 'from "Paging" where Number >= $from order by Number as long',
					queryParameters: '{"from": 100}',
					limit: 7,
					options: { waitForNonStaleResults: true },
				}),
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Query').map((item) => item.Number)).toEqual([
			100, 101, 102, 103, 104, 105, 106,
		]);
	});

	it("respects a limit clause in the user's query", async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Query own limit', credential, [
				queryStep({ query: 'from "Paging" order by id() limit 3', returnAll: true }),
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Query').map((item) => item.Number)).toEqual([0, 1, 2]);
	});
});
