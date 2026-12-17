import type { IDataObject, IHttpRequestOptions } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { httpResponse, resourceLocator } from './helpers/executeFunctions';
import { bulkCommands, documentItem, execute, executeFailure } from './helpers/node';

function putResult(command: IDataObject) {
	const id = (command.Id as string).endsWith('/')
		? `${command.Id}0000000000000000001-A`
		: command.Id;
	return {
		Type: 'PUT',
		'@id': id,
		'@collection': ((command.Document as IDataObject)['@metadata'] as IDataObject | undefined)?.[
			'@collection'
		],
		'@change-vector': 'A:1-abc',
		'@last-modified': '2026-12-02T10:00:00.0000000Z',
	};
}

function respondToBatch(request: IHttpRequestOptions) {
	return {
		Results: bulkCommands(request.body).map((command) => {
			if (command.Type === 'PUT') return putResult(command);
			if (command.Type === 'DELETE') return { Type: 'DELETE', Id: command.Id, Deleted: true };
			return {
				Type: 'PATCH',
				Id: command.Id,
				ChangeVector: 'A:2-abc',
				LastModified: '2026-12-02T10:00:00.0000000Z',
				PatchStatus: 'Patched',
				Debug: null,
			};
		}),
	};
}

describe('document create', () => {
	it('stores the document only if the ID is new, in the chosen collection', async () => {
		const { output, requests } = await execute({
			parameters: documentItem('create', {
				documentId: 'orders/1-A',
				collection: resourceLocator('Orders'),
				documentData:
					'{"Total": 10, "@metadata": {"@collection": "Old", "@flags": "HasRevisions"}}',
			}),
			respond: respondToBatch,
		});

		expect(requests[0].options).toMatchObject({
			method: 'POST',
			url: '/databases/Northwind/bulk_docs',
		});
		expect(bulkCommands(requests[0].options.body)).toEqual([
			{
				Type: 'PUT',
				Id: 'orders/1-A',
				ChangeVector: '',
				Document: {
					Total: 10,
					'@metadata': { '@collection': 'Orders', '@flags': 'HasRevisions' },
				},
			},
		]);
		expect(output).toEqual([
			{
				json: {
					id: 'orders/1-A',
					changeVector: 'A:1-abc',
					collection: 'Orders',
					lastModified: '2026-12-02T10:00:00.0000000Z',
				},
				pairedItem: { item: 0 },
			},
		]);
	});

	it('lets RavenDB generate the ID from the collection when no ID is given', async () => {
		const { output, requests } = await execute({
			parameters: [
				documentItem('create', { collection: resourceLocator('Orders'), documentData: {} }),
				documentItem('create', {
					documentData: { '@metadata': { '@collection': 'Invoices' } },
				}),
			],
			respond: respondToBatch,
		});

		expect(bulkCommands(requests[0].options.body).map((command) => command.Id)).toEqual([
			'orders/',
			'invoices/',
		]);
		expect(output.map((item) => item.json.id)).toEqual([
			'orders/0000000000000000001-A',
			'invoices/0000000000000000001-A',
		]);
	});

	it.each([
		['Create without an ID', 'create', {}],
		['Create with an ID', 'create', { documentId: 'orders/1-A' }],
		['Create or Update', 'upsert', { documentId: 'orders/1-A' }],
	])(
		'refuses %s for a document with no collection, which would land in @empty',
		async (_label, operation, parameters) => {
			const { error, requests } = await executeFailure({
				parameters: documentItem(operation, {
					...parameters,
					collection: resourceLocator(' '),
					documentData: { Total: 1, '@metadata': { '@flags': 'HasRevisions' } },
				}),
			});

			expect(error).toBeInstanceOf(NodeOperationError);
			expect(error).toMatchObject({
				message: 'Set a Collection, or "@collection" under "@metadata" in the document data',
				context: { itemIndex: 0 },
			});
			expect(requests).toHaveLength(0);
		},
	);

	it.each([
		['invalid JSON', '{not json', '"Document Data" is not valid JSON'],
		['a JSON array', '[1, 2]', '"Document Data" must be a JSON object'],
	])('rejects %s without calling RavenDB', async (_label, documentData, message) => {
		const { error, requests } = await executeFailure({
			parameters: documentItem('create', { documentId: 'orders/1-A', documentData }),
		});

		expect(error).toMatchObject({ message });
		expect(requests).toHaveLength(0);
	});
});

describe('document create or update', () => {
	it('stores the document without a change vector check by default', async () => {
		const { requests } = await execute({
			parameters: documentItem('upsert', {
				documentId: 'orders/1-A',
				documentData: { Total: 10, '@metadata': { '@collection': 'Orders' } },
			}),
			respond: respondToBatch,
		});

		expect(bulkCommands(requests[0].options.body)).toEqual([
			{
				Type: 'PUT',
				Id: 'orders/1-A',
				Document: { Total: 10, '@metadata': { '@collection': 'Orders' } },
			},
		]);
	});

	it('sends the change vector option', async () => {
		const { requests } = await execute({
			parameters: documentItem('upsert', {
				documentId: 'orders/1-A',
				collection: resourceLocator('Orders'),
				documentData: {},
				options: { changeVector: ' A:7-abc ' },
			}),
			respond: respondToBatch,
		});

		expect(bulkCommands(requests[0].options.body)[0]).toMatchObject({ ChangeVector: 'A:7-abc' });
	});
});

describe('document patch', () => {
	it('sends the script with its parameters, and the script for a missing document', async () => {
		const { output, requests } = await execute({
			parameters: documentItem('patch', {
				documentId: 'orders/1-A',
				patchScript: 'this.Total += args.amount;',
				scriptParameters: '{"amount": 5}',
				options: { scriptIfMissing: 'this.Total = args.amount;', changeVector: 'A:1-abc' },
			}),
			respond: respondToBatch,
		});

		expect(bulkCommands(requests[0].options.body)).toEqual([
			{
				Type: 'PATCH',
				Id: 'orders/1-A',
				ChangeVector: 'A:1-abc',
				Patch: { Script: 'this.Total += args.amount;', Values: { amount: 5 } },
				PatchIfMissing: { Script: 'this.Total = args.amount;', Values: { amount: 5 } },
			},
		]);
		expect(output[0].json).toEqual({
			id: 'orders/1-A',
			status: 'Patched',
			changeVector: 'A:2-abc',
			lastModified: '2026-12-02T10:00:00.0000000Z',
		});
	});

	it('reports a missing document as DocumentDoesNotExist without a change vector', async () => {
		const { output } = await execute({
			parameters: documentItem('patch', { documentId: 'orders/404', patchScript: 'this.X = 1;' }),
			respond: () => ({
				Results: [
					{
						Type: 'PATCH',
						Id: 'orders/404',
						ChangeVector: null,
						LastModified: '0001-01-01T00:00:00.0000000',
						PatchStatus: 'DocumentDoesNotExist',
						Debug: null,
					},
				],
			}),
		});

		expect(output[0].json).toEqual({ id: 'orders/404', status: 'DocumentDoesNotExist' });
	});

	it('requires a patch script', async () => {
		const { error } = await executeFailure({
			parameters: documentItem('patch', { documentId: 'orders/1-A', patchScript: '  ' }),
		});

		expect(error).toMatchObject({ message: 'Patch Script is required' });
	});
});

describe('document delete', () => {
	it('reports whether each document existed', async () => {
		const { output, requests } = await execute({
			parameters: [
				documentItem('delete', { documentId: 'orders/1-A' }),
				documentItem('delete', { documentId: 'orders/2-A', options: { changeVector: 'A:3-abc' } }),
			],
			respond: (request) => ({
				Results: bulkCommands(request.body).map((command, index) => ({
					Type: 'DELETE',
					Id: command.Id,
					Deleted: index === 0,
				})),
			}),
		});

		expect(bulkCommands(requests[0].options.body)).toEqual([
			{ Type: 'DELETE', Id: 'orders/1-A' },
			{ Type: 'DELETE', Id: 'orders/2-A', ChangeVector: 'A:3-abc' },
		]);
		expect(output).toEqual([
			{ json: { id: 'orders/1-A', deleted: true }, pairedItem: { item: 0 } },
			{ json: { id: 'orders/2-A', deleted: false }, pairedItem: { item: 1 } },
		]);
	});
});

describe('batching', () => {
	const deleteItem = (id: string, database = 'Northwind') =>
		documentItem('delete', {
			documentId: id,
			database: resourceLocator(database),
			options: { batchSize: 2 },
		});

	it('sends items in batches per database and keeps the output in input order', async () => {
		const { output, requests } = await execute({
			parameters: [
				deleteItem('a/1'),
				deleteItem('b/1', 'Archive'),
				deleteItem('a/2'),
				deleteItem('a/3'),
			],
			respond: respondToBatch,
		});

		expect(
			requests.map((request) => [
				request.options.url,
				bulkCommands(request.options.body).map((command) => command.Id),
			]),
		).toEqual([
			['/databases/Northwind/bulk_docs', ['a/1', 'a/2']],
			['/databases/Northwind/bulk_docs', ['a/3']],
			['/databases/Archive/bulk_docs', ['b/1']],
		]);
		expect(output.map((item) => [item.json.id, item.pairedItem])).toEqual([
			['a/1', { item: 0 }],
			['b/1', { item: 1 }],
			['a/2', { item: 2 }],
			['a/3', { item: 3 }],
		]);
	});

	const conflict = {
		Type: 'Raven.Client.Exceptions.ConcurrencyException',
		Message: 'Document a/2 has change vector A:9-abc, but Delete was called with A:1-abc',
	};
	const rejectA2 = (request: IHttpRequestOptions) =>
		bulkCommands(request.body).some((command) => command.Id === 'a/2')
			? httpResponse(409, conflict)
			: respondToBatch(request);

	it('resends a rejected batch item by item when Continue On Fail is set, so only the failing item errors', async () => {
		const { output, requests } = await execute({
			parameters: [deleteItem('a/1'), deleteItem('a/2'), deleteItem('a/3'), deleteItem(' ')],
			continueOnFail: true,
			respond: rejectA2,
		});

		expect(requests.map((request) => bulkCommands(request.options.body).map((c) => c.Id))).toEqual([
			['a/1', 'a/2'],
			['a/1'],
			['a/2'],
			['a/3'],
		]);
		expect(output).toEqual([
			{ json: { id: 'a/1', deleted: true }, pairedItem: { item: 0 } },
			{ json: { error: conflict.Message }, pairedItem: { item: 1 } },
			{ json: { id: 'a/3', deleted: true }, pairedItem: { item: 2 } },
			{ json: { error: 'Document ID is required' }, pairedItem: { item: 3 } },
		]);
	});

	it('does not resend item by item when the whole batch fails for a reason no item causes', async () => {
		const unknownCertificate = {
			Type: 'InvalidAuth',
			Message: "The supplied client certificate 'CN=x' is unknown to the server.",
		};
		const { output, requests } = await execute({
			parameters: [deleteItem('a/1'), deleteItem('a/2')],
			continueOnFail: true,
			respond: () => httpResponse(403, unknownCertificate),
		});

		expect(requests).toHaveLength(1);
		expect(output.map((item) => item.json.error)).toEqual([
			'RavenDB does not recognize the client certificate',
			'RavenDB does not recognize the client certificate',
		]);
	});

	it('reports a rejected batch at the item RavenDB names', async () => {
		const { error } = await executeFailure({
			parameters: [deleteItem('a/1'), deleteItem('a/2'), deleteItem('a/3')],
			respond: rejectA2,
		});

		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({ httpCode: '409', context: { itemIndex: 1 } });
	});

	it('reports a rejected batch at its first item when RavenDB names none of them', async () => {
		const { error } = await executeFailure({
			parameters: [deleteItem('a/1'), deleteItem('a/2'), deleteItem('a/3')],
			respond: (request) =>
				bulkCommands(request.body).some((command) => command.Id === 'a/3')
					? httpResponse(409, { Type: 'ConcurrencyException', Message: 'conflict' })
					: respondToBatch(request),
		});

		expect(error).toMatchObject({ httpCode: '409', context: { itemIndex: 2 } });
	});

	it('does not mistake an ID that only starts with another for it', async () => {
		const { error } = await executeFailure({
			parameters: [deleteItem('a/1'), deleteItem('a/1-A')],
			respond: () =>
				httpResponse(409, {
					Type: 'Raven.Client.Exceptions.ConcurrencyException',
					Message: 'Document a/1-A has change vector A:9-abc, but Delete was called with A:1-abc',
				}),
		});

		expect(error).toMatchObject({ context: { itemIndex: 1 } });
	});
});
