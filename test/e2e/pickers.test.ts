import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createRavenDbHttp } from '../support/ravenDbHttp';
import { pemCredential } from './credentials';
import { signIn } from './restApi';
import { n8nSendsClientCertificate } from './version';

const database = inject('database');
const http = createRavenDbHttp(inject('ravendb'));
const databaseLocator = { __rl: true, mode: 'list', value: database };

let session: Awaited<ReturnType<typeof signIn>>;

afterAll(async () => await http.close());

describe.runIf(n8nSendsClientCertificate)('RavenDB pickers in n8n', () => {
	beforeAll(async () => {
		session = await signIn();
		await http.send('PUT', `/databases/${encodeURIComponent(database)}/docs`, {
			qs: { id: 'pickers/1' },
			body: { '@metadata': { '@collection': 'PickerCollection' } },
		});
	});

	it('lists the databases the certificate can access', async () => {
		const result = await session.searchList(pemCredential, 'database', 'searchDatabases', {
			resource: 'document',
			operation: 'get',
		});

		expect(result.results).toContainEqual({ name: database, value: database });
	});

	it('lists the collections of the chosen database', async () => {
		const result = await session.searchList(pemCredential, 'collection', 'searchCollections', {
			resource: 'document',
			operation: 'create',
			database: databaseLocator,
		});

		expect(result.results).toContainEqual({ name: 'PickerCollection', value: 'PickerCollection' });
	});
});
