import type { IHttpRequestOptions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { httpResponse, resourceLocator } from './helpers/executeFunctions';
import { documentItem, execute, executeFailure } from './helpers/node';

const order = (id: string) => ({ Total: 10, '@metadata': { '@id': id, '@collection': 'Orders' } });

function requestedIds(request: IHttpRequestOptions) {
	const query = (request.url as string).split('?')[1];
	return new URLSearchParams(query).getAll('id');
}

function respondWithStored(stored: string[]) {
	return (request: IHttpRequestOptions) => {
		const ids = requestedIds(request);
		if (ids.length === 1 && !stored.includes(ids[0])) return httpResponse(404);
		return {
			Results: ids.map((id) => (stored.includes(id) ? order(id) : null)),
			Includes: {},
		};
	};
}

describe('document get', () => {
	it('loads the document by ID and emits it without the Results envelope', async () => {
		const { output, requests } = await execute({
			parameters: documentItem('get', { documentId: ' orders/1-A ' }),
			credentials: { serverUrl: 'https://a.ravendb.example:8080//' },
			respond: respondWithStored(['orders/1-A']),
		});

		expect(requests[0].options).toMatchObject({
			method: 'GET',
			baseURL: 'https://a.ravendb.example:8080',
			url: '/databases/Northwind/docs?id=orders%2F1-A',
		});
		expect(output).toEqual([{ json: order('orders/1-A'), pairedItem: { item: 0 } }]);
	});

	it('loads every item in one request per database, asking for each ID once', async () => {
		const { output, requests } = await execute({
			parameters: [
				documentItem('get', { documentId: 'orders/1-A' }),
				documentItem('get', { documentId: 'orders/2-A' }),
				documentItem('get', { documentId: 'orders/1-A' }),
				documentItem('get', {
					documentId: 'orders/3-A',
					database: resourceLocator('Archive', 'name'),
				}),
			],
			respond: respondWithStored(['orders/1-A', 'orders/2-A', 'orders/3-A']),
		});

		expect(requests.map((request) => request.options.url)).toEqual([
			'/databases/Northwind/docs?id=orders%2F1-A&id=orders%2F2-A',
			'/databases/Archive/docs?id=orders%2F3-A',
		]);
		expect(output).toEqual([
			{ json: order('orders/1-A'), pairedItem: { item: 0 } },
			{ json: order('orders/2-A'), pairedItem: { item: 1 } },
			{ json: order('orders/1-A'), pairedItem: { item: 2 } },
			{ json: order('orders/3-A'), pairedItem: { item: 3 } },
		]);
	});

	it('asks for at most 100 IDs per request', async () => {
		const ids = Array.from({ length: 150 }, (_, index) => `orders/${index}`);

		const { output, requests } = await execute({
			parameters: ids.map((documentId) => documentItem('get', { documentId })),
			respond: respondWithStored(ids),
		});

		expect(requests.map((request) => requestedIds(request.options).length)).toEqual([100, 50]);
		expect(output).toHaveLength(150);
	});

	it('fails for a document that does not exist', async () => {
		const { error } = await executeFailure({
			parameters: [
				documentItem('get', { documentId: 'orders/1-A' }),
				documentItem('get', { documentId: 'orders/404' }),
			],
			respond: respondWithStored(['orders/1-A']),
		});

		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error).toMatchObject({
			message: 'Document "orders/404" does not exist in database "Northwind"',
			context: { itemIndex: 1 },
		});
	});

	it('fails for a single missing document, which RavenDB answers with 404', async () => {
		const { error } = await executeFailure({
			parameters: documentItem('get', { documentId: 'orders/404' }),
			respond: respondWithStored([]),
		});

		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error).toMatchObject({
			message: 'Document "orders/404" does not exist in database "Northwind"',
		});
	});

	it('emits an empty item for a missing document when Return Empty Item If Missing is on', async () => {
		const { output } = await execute({
			parameters: documentItem('get', {
				documentId: 'orders/404',
				options: { returnEmptyIfMissing: true },
			}),
			respond: respondWithStored([]),
		});

		expect(output).toEqual([{ json: {}, pairedItem: { item: 0 } }]);
	});

	it('emits error items only for the items that failed when Continue On Fail is set', async () => {
		const { output } = await execute({
			parameters: [
				documentItem('get', { documentId: 'orders/1-A' }),
				documentItem('get', { documentId: 'orders/404' }),
				documentItem('get', { documentId: ' ' }),
				documentItem('get', { documentId: 'orders/9', database: resourceLocator('Broken') }),
			],
			continueOnFail: true,
			respond: (request) =>
				(request.url as string).startsWith('/databases/Broken')
					? httpResponse(500, {
							Type: 'Raven.Client.Exceptions.Database.DatabaseDoesNotExistException',
							Message: "Database 'Broken' does not exist.",
						})
					: respondWithStored(['orders/1-A'])(request),
		});

		expect(output).toEqual([
			{ json: order('orders/1-A'), pairedItem: { item: 0 } },
			{
				json: { error: 'Document "orders/404" does not exist in database "Northwind"' },
				pairedItem: { item: 1 },
			},
			{ json: { error: 'Document ID is required' }, pairedItem: { item: 2 } },
			{ json: { error: "Database 'Broken' does not exist." }, pairedItem: { item: 3 } },
		]);
	});

	it('rejects an empty database', async () => {
		const { error } = await executeFailure({
			parameters: documentItem('get', { documentId: 'orders/1-A', database: resourceLocator(' ') }),
		});

		expect(error).toMatchObject({ message: 'Database is required' });
	});
});
