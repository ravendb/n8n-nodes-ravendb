import { describe, expect, it } from 'vitest';

import { db, putDocument, uniqueName, type RavenDbError, type StoredDocument } from './client';

type BatchCommand = Record<string, unknown> & { Type: 'PUT' | 'PATCH' | 'DELETE'; Id: string };

interface BatchResult {
	Results: Array<Record<string, unknown>>;
}

async function batch(commands: BatchCommand[]) {
	return await db<BatchResult & RavenDbError>('POST', '/bulk_docs', {
		body: { Commands: commands },
	});
}

async function load(id: string) {
	const response = await db<{ Results: StoredDocument[] }>('GET', '/docs', { qs: { id } });
	return response.status === 404 ? undefined : response.body.Results[0];
}

const isoDate = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);

describe('POST /bulk_docs', () => {
	describe('PUT command', () => {
		it('returns the ID, collection, change vector and last-modified of each stored document', async () => {
			const id = `${uniqueName('orders')}/1`;

			const response = await batch([
				{ Type: 'PUT', Id: id, Document: { Total: 1, '@metadata': { '@collection': 'Orders' } } },
			]);

			expect(response.status).toBe(201);
			expect(response.body.Results).toEqual([
				{
					Type: 'PUT',
					'@id': id,
					'@collection': 'Orders',
					'@change-vector': expect.any(String),
					'@last-modified': isoDate,
				},
			]);
		});

		it('creates only when ChangeVector is "" and fails with a ConcurrencyException if the ID exists', async () => {
			const id = `${uniqueName('orders')}/1`;
			const command: BatchCommand = {
				Type: 'PUT',
				Id: id,
				Document: { Total: 1 },
				ChangeVector: '',
			};

			const created = await batch([command]);
			const duplicate = await batch([command]);

			expect(created.status).toBe(201);
			expect(duplicate.status).toBe(409);
			expect(duplicate.body.Type).toBe('Raven.Client.Exceptions.ConcurrencyException');
		});

		it('generates a server-side ID for an ID ending in "/"', async () => {
			const prefix = uniqueName('orders');

			const response = await batch([{ Type: 'PUT', Id: `${prefix}/`, Document: { Total: 1 } }]);

			expect(response.body.Results[0]['@id']).toMatch(new RegExp(`^${prefix}/\\d{19}-A$`));
		});

		it('assigns the next identity for an ID ending in "|"', async () => {
			const prefix = uniqueName('invoices');

			const response = await batch([
				{ Type: 'PUT', Id: `${prefix}|`, Document: {} },
				{ Type: 'PUT', Id: `${prefix}|`, Document: {} },
			]);

			expect(response.body.Results.map((result) => result['@id'])).toEqual([
				`${prefix}/1`,
				`${prefix}/2`,
			]);
		});
	});

	describe('PUT command with metadata', () => {
		it('accepts a document exactly as GET returned it, recomputing the server-side metadata', async () => {
			const id = `${uniqueName('orders')}/1`;
			await putDocument(id, 'Orders', { Total: 1 });
			const loaded = await load(id);
			const copyId = `${id}-copy`;

			const response = await batch([
				{ Type: 'PUT', Id: id, Document: { ...loaded, Total: 2 } },
				{ Type: 'PUT', Id: copyId, Document: loaded, ChangeVector: '' },
			]);

			expect(response.status).toBe(201);
			expect((await load(id))?.Total).toBe(2);
			expect((await load(copyId))?.['@metadata']).toMatchObject({
				'@id': copyId,
				'@collection': 'Orders',
			});
		});

		it('refuses to move an existing document to another collection', async () => {
			const id = `${uniqueName('orders')}/1`;
			await putDocument(id, 'Orders');

			const response = await batch([
				{ Type: 'PUT', Id: id, Document: { '@metadata': { '@collection': 'Invoices' } } },
			]);

			expect(response.body.Type).toBe(
				'Raven.Client.Exceptions.Documents.DocumentCollectionMismatchException',
			);
			expect(response.status).toBeGreaterThanOrEqual(400);
		});
	});

	describe('PATCH command', () => {
		it('runs the script with its parameters and reports Patched', async () => {
			const id = `${uniqueName('orders')}/1`;
			await putDocument(id, 'Orders', { Total: 10 });

			const response = await batch([
				{
					Type: 'PATCH',
					Id: id,
					Patch: { Script: 'this.Total += args.amount', Values: { amount: 5 } },
				},
			]);

			expect(response.status).toBe(201);
			expect(response.body.Results).toEqual([
				{
					Type: 'PATCH',
					Id: id,
					ChangeVector: expect.any(String),
					LastModified: isoDate,
					PatchStatus: 'Patched',
					Debug: null,
				},
			]);
			expect((await load(id))?.Total).toBe(15);
		});

		it('reports NotModified, without a change vector, when the script changes nothing', async () => {
			const id = `${uniqueName('orders')}/1`;
			await putDocument(id, 'Orders', { Total: 10 });

			const response = await batch([
				{ Type: 'PATCH', Id: id, Patch: { Script: 'this.Total = 10;', Values: {} } },
			]);

			expect(response.body.Results[0]).toMatchObject({
				PatchStatus: 'NotModified',
				ChangeVector: null,
			});
		});

		it('reports DocumentDoesNotExist for a missing document', async () => {
			const id = `${uniqueName('orders')}/1`;

			const response = await batch([
				{ Type: 'PATCH', Id: id, Patch: { Script: 'this.Total = 1', Values: {} } },
			]);

			expect(response.body.Results[0]).toMatchObject({
				PatchStatus: 'DocumentDoesNotExist',
				ChangeVector: null,
			});
		});

		it('runs PatchIfMissing for a missing document and reports Created', async () => {
			const id = `${uniqueName('orders')}/1`;

			const response = await batch([
				{
					Type: 'PATCH',
					Id: id,
					Patch: { Script: 'this.Total += 1', Values: {} },
					PatchIfMissing: { Script: 'this.Total = args.initial', Values: { initial: 7 } },
				},
			]);

			expect(response.body.Results[0]).toMatchObject({ PatchStatus: 'Created' });
			expect((await load(id))?.Total).toBe(7);
		});

		it('rejects a stale ChangeVector', async () => {
			const id = `${uniqueName('orders')}/1`;
			const first = await putDocument(id, 'Orders', { Total: 1 });
			await putDocument(id, 'Orders', { Total: 2 });

			const response = await batch([
				{
					Type: 'PATCH',
					Id: id,
					ChangeVector: first.ChangeVector,
					Patch: { Script: 'this.Total = 3', Values: {} },
				},
			]);

			expect(response.status).toBe(409);
			expect(response.body.Type).toBe('Raven.Client.Exceptions.ConcurrencyException');
		});
	});

	describe('DELETE command', () => {
		it('reports whether each document existed', async () => {
			const id = `${uniqueName('orders')}/1`;
			await putDocument(id, 'Orders');

			const response = await batch([
				{ Type: 'DELETE', Id: id },
				{ Type: 'DELETE', Id: `${id}-missing` },
			]);

			expect(response.body.Results).toEqual([
				{ Type: 'DELETE', Id: id, Deleted: true, ChangeVector: null },
				{ Type: 'DELETE', Id: `${id}-missing`, Deleted: false },
			]);
		});

		it('rejects a stale ChangeVector', async () => {
			const id = `${uniqueName('orders')}/1`;
			const first = await putDocument(id, 'Orders', { Total: 1 });
			await putDocument(id, 'Orders', { Total: 2 });

			const response = await batch([{ Type: 'DELETE', Id: id, ChangeVector: first.ChangeVector }]);

			expect(response.status).toBe(409);
			expect(response.body.Type).toBe('Raven.Client.Exceptions.ConcurrencyException');
		});
	});

	it('applies no command when one command in the batch fails', async () => {
		const prefix = uniqueName('orders');
		await putDocument(`${prefix}/existing`, 'Orders');

		const response = await batch([
			{ Type: 'PUT', Id: `${prefix}/new`, Document: { Total: 1 } },
			{ Type: 'PUT', Id: `${prefix}/existing`, Document: { Total: 2 }, ChangeVector: '' },
		]);

		expect(response.status).toBe(409);
		expect(await load(`${prefix}/new`)).toBeUndefined();
	});

	it('returns results in command order across command types', async () => {
		const prefix = uniqueName('orders');
		await putDocument(`${prefix}/patch`, 'Orders', { Total: 1 });
		await putDocument(`${prefix}/delete`, 'Orders');

		const response = await batch([
			{ Type: 'DELETE', Id: `${prefix}/delete` },
			{ Type: 'PUT', Id: `${prefix}/put`, Document: {} },
			{ Type: 'PATCH', Id: `${prefix}/patch`, Patch: { Script: 'this.Total = 2', Values: {} } },
		]);

		expect(response.body.Results.map((result) => result.Type)).toEqual(['DELETE', 'PUT', 'PATCH']);
	});
});
