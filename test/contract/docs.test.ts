import { describe, expect, it } from 'vitest';

import { db, putDocument, uniqueName, type RavenDbError, type StoredDocument } from './client';

interface LoadResult {
	Results: Array<StoredDocument | null>;
	Includes: Record<string, unknown>;
}

describe('PUT /docs?id=', () => {
	it('stores the document and returns its ID and change vector', async () => {
		const id = `${uniqueName('orders')}/1`;

		const response = await db<{ Id: string; ChangeVector: string }>('PUT', '/docs', {
			qs: { id },
			body: { Total: 10, '@metadata': { '@collection': 'Orders' } },
		});

		expect(response.status).toBe(201);
		expect(response.body).toEqual({ Id: id, ChangeVector: expect.any(String) });
	});

	it('rejects a stale change vector in If-Match with a ConcurrencyException', async () => {
		const id = `${uniqueName('orders')}/1`;
		const first = await putDocument(id, 'Orders', { Total: 1 });
		await putDocument(id, 'Orders', { Total: 2 });

		const response = await db<RavenDbError>('PUT', '/docs', {
			qs: { id },
			headers: { 'If-Match': `"${first.ChangeVector}"` },
			body: { Total: 3, '@metadata': { '@collection': 'Orders' } },
		});

		expect(response.status).toBe(409);
		expect(response.body.Type).toBe('Raven.Client.Exceptions.ConcurrencyException');
	});
});

describe('GET /docs?id=', () => {
	it('wraps a single document in Results with its metadata', async () => {
		const id = `${uniqueName('orders')}/1`;
		const stored = await putDocument(id, 'Orders', { Total: 10 });

		const response = await db<LoadResult>('GET', '/docs', { qs: { id } });

		expect(response.status).toBe(200);
		expect(response.body).toEqual({
			Results: [
				{
					Total: 10,
					'@metadata': {
						'@collection': 'Orders',
						'@change-vector': stored.ChangeVector,
						'@id': id,
						'@last-modified': expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
					},
				},
			],
			Includes: {},
		});
	});

	it('answers 404 with an empty body for a single missing ID', async () => {
		const response = await db('GET', '/docs', { qs: { id: `${uniqueName('missing')}/1` } });

		expect(response.status).toBe(404);
		expect(response.text).toBe('');
	});

	it('loads several IDs in request order, with null for a missing one', async () => {
		const prefix = uniqueName('orders');
		await putDocument(`${prefix}/1`, 'Orders', { Total: 1 });
		await putDocument(`${prefix}/2`, 'Orders', { Total: 2 });

		const response = await db<LoadResult>('GET', '/docs', {
			qs: { id: [`${prefix}/2`, `${prefix}/missing`, `${prefix}/1`] },
		});

		expect(response.status).toBe(200);
		expect(response.body.Results.map((document) => document?.['@metadata']['@id'] ?? null)).toEqual(
			[`${prefix}/2`, null, `${prefix}/1`],
		);
	});

	it('answers 200 with only nulls when several IDs are all missing', async () => {
		const prefix = uniqueName('missing');

		const response = await db<LoadResult>('GET', '/docs', {
			qs: { id: [`${prefix}/1`, `${prefix}/2`] },
		});

		expect(response.status).toBe(200);
		expect(response.body.Results).toEqual([null, null]);
	});
});

describe('DELETE /docs?id=', () => {
	it('answers 204 whether or not the document exists', async () => {
		const id = `${uniqueName('orders')}/1`;
		await putDocument(id, 'Orders');

		const deleted = await db('DELETE', '/docs', { qs: { id } });
		const missing = await db('DELETE', '/docs', { qs: { id } });

		expect(deleted.status).toBe(204);
		expect(missing.status).toBe(204);
		expect((await db('GET', '/docs', { qs: { id } })).status).toBe(404);
	});
});
