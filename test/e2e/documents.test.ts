import type { IDataObject } from 'n8n-workflow';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createRavenDbHttp } from '../support/ravenDbHttp';
import {
	failoverCredential,
	passphraseCredential,
	pemCredential,
	pfxCredential,
	untrustedCredential,
} from './credentials';
import { executeWorkflow, importCredential, nodeError, nodeOutput } from './n8n';
import { n8nSendsClientCertificate } from './version';
import { credentialFixture, ravenDbWorkflow } from './workflows';

const environment = inject('ravendb');
const database = inject('database');
const http = createRavenDbHttp(environment);

const trusted = credentialFixture('RavenDB e2e', pemCredential);
const passphrase = credentialFixture('RavenDB e2e passphrase', passphraseCredential);
const pfx = credentialFixture('RavenDB e2e pfx', pfxCredential);
const untrusted = credentialFixture('RavenDB e2e untrusted', untrustedCredential);
const failover = credentialFixture('RavenDB e2e failover', failoverCredential);

const databaseLocator = { __rl: true, mode: 'list', value: database };
const collectionLocator = (name: string) => ({ __rl: true, mode: 'name', value: name });

const document = (operation: string, parameters: IDataObject = {}) => ({
	resource: 'document',
	operation,
	database: databaseLocator,
	...parameters,
});

const documentPath = `/databases/${encodeURIComponent(database)}/docs`;

async function load(id: string) {
	const response = await http.send<{ Results: IDataObject[] }>('GET', documentPath, {
		qs: { id },
	});
	return response.status === 404 ? undefined : response.body.Results[0];
}

async function store(id: string, collection: string, data: IDataObject = {}) {
	await http.send('PUT', documentPath, {
		qs: { id },
		body: { ...data, '@metadata': { '@collection': collection } },
	});
}

beforeAll(async () => {
	for (const credential of [trusted, passphrase, pfx, untrusted, failover]) {
		await importCredential(credential);
	}
});

afterAll(async () => await http.close());

describe.runIf(n8nSendsClientCertificate)('RavenDB node in n8n', () => {
	it('creates, reads, patches, queries and deletes a document, chaining IDs and change vectors', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Document round trip', trusted, [
				{
					name: 'Create',
					parameters: document('create', {
						collection: collectionLocator('People'),
						documentData: JSON.stringify({ Name: 'Alice' }),
					}),
				},
				{
					name: 'Get',
					parameters: document('get', { documentId: '={{ $json.id }}' }),
				},
				{
					name: 'Patch',
					parameters: document('patch', {
						documentId: "={{ $json['@metadata']['@id'] }}",
						patchScript: 'this.Name = args.name;',
						scriptParameters: '{"name": "Alicia"}',
						options: { changeVector: "={{ $json['@metadata']['@change-vector'] }}" },
					}),
				},
				{
					name: 'Query',
					parameters: {
						resource: 'query',
						operation: 'run',
						database: databaseLocator,
						query: 'from "People" where id() = $id',
						queryParameters: '={{ JSON.stringify({ id: $json.id }) }}',
					},
				},
				{
					name: 'Delete',
					parameters: document('delete', { documentId: "={{ $json['@metadata']['@id'] }}" }),
				},
			]),
		);

		expect(run.status).toBe('success');
		const [created] = nodeOutput(run, 'Create');
		expect(created).toEqual({
			id: expect.stringMatching(/^people\/\d{19}-A$/),
			changeVector: expect.any(String),
			collection: 'People',
			lastModified: expect.any(String),
		});
		expect(nodeOutput(run, 'Get')).toEqual([expect.objectContaining({ Name: 'Alice' })]);
		expect(nodeOutput(run, 'Patch')).toEqual([
			expect.objectContaining({ id: created.id, status: 'Patched' }),
		]);
		expect(nodeOutput(run, 'Query')).toEqual([expect.objectContaining({ Name: 'Alicia' })]);
		expect(nodeOutput(run, 'Delete')).toEqual([{ id: created.id, deleted: true }]);
		expect(await load(created.id as string)).toBeUndefined();
	});

	it('patches every queried document', async () => {
		for (const index of [1, 2, 3]) await store(`batch/${index}`, 'BatchPeople', { Visits: index });

		const run = await executeWorkflow(
			ravenDbWorkflow('Batch patch', trusted, [
				{
					name: 'Query',
					parameters: {
						resource: 'query',
						operation: 'run',
						database: databaseLocator,
						query: 'from "BatchPeople" order by id()',
						queryParameters: '{}',
					},
				},
				{
					name: 'Patch',
					parameters: document('patch', {
						documentId: "={{ $json['@metadata']['@id'] }}",
						patchScript: 'this.Visits += 10;',
					}),
				},
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Patch').map((item) => [item.id, item.status])).toEqual([
			['batch/1', 'Patched'],
			['batch/2', 'Patched'],
			['batch/3', 'Patched'],
		]);
		expect((await load('batch/3'))?.Visits).toBe(13);
	});

	it('returns an empty item for a missing document when asked to', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Missing document', trusted, [
				{
					name: 'Get',
					parameters: document('get', {
						documentId: 'people/missing',
						options: { returnEmptyIfMissing: true },
					}),
				},
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Get')).toEqual([{}]);
	});

	it('refuses to create a document whose ID already exists', async () => {
		await store('people/existing', 'People');

		const run = await executeWorkflow(
			ravenDbWorkflow('Create conflict', trusted, [
				{
					name: 'Create',
					parameters: document('create', {
						documentId: 'people/existing',
						collection: collectionLocator('People'),
						documentData: '{}',
					}),
				},
			]),
		);

		expect(run.status).toBe('error');
		expect(nodeError(run, 'Create')).toMatchObject({
			httpCode: '409',
			description: 'Raven.Client.Exceptions.ConcurrencyException',
		});
	});

	it.each([
		['a passphrase-protected private key', () => passphrase],
		['a Base64 PFX with a passphrase', () => pfx],
		['the second server URL when the first cannot be reached', () => failover],
	])('reads a document using %s', async (label, credential) => {
		const id = `people/${label.length}`;
		await store(id, 'People', { Name: 'Bob' });

		const run = await executeWorkflow(
			ravenDbWorkflow(`Read with ${label}`, credential(), [
				{ name: 'Get', parameters: document('get', { documentId: id }) },
			]),
		);

		expect(run.status).toBe('success');
		expect(nodeOutput(run, 'Get')).toEqual([expect.objectContaining({ Name: 'Bob' })]);
	});

	it('explains that the server does not recognize the client certificate', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Untrusted certificate', untrusted, [
				{ name: 'Get', parameters: document('get', { documentId: 'people/1' }) },
			]),
		);

		expect(run.status).toBe('error');
		expect(nodeError(run, 'Get')).toMatchObject({
			message: 'RavenDB does not recognize the client certificate',
			httpCode: '403',
		});
	});
});
