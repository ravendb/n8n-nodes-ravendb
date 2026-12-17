import type { IDataObject } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { httpResponse, resourceLocator } from './helpers/executeFunctions';
import { execute, executeFailure } from './helpers/node';

const order = {
	Company: 'companies/1-A',
	'@metadata': { '@id': 'orders/1-A', '@collection': 'Orders' },
};

const queryItem = (query: string, queryParameters: string | IDataObject = {}): IDataObject => ({
	resource: 'query',
	operation: 'run',
	database: resourceLocator('Northwind'),
	query,
	queryParameters,
});

describe('query run', () => {
	it('posts the RQL with parameters and emits one item per result', async () => {
		const results = [order, { ...order, Company: 'companies/2-A' }];
		const { output, requests } = await execute({
			parameters: queryItem(
				'from "Orders" where Company = $company',
				'{"company": "companies/1-A"}',
			),
			respond: () => ({ Results: results, TotalResults: 2 }),
		});

		expect(requests[0].options).toMatchObject({
			method: 'POST',
			url: '/databases/Northwind/queries',
		});
		expect(JSON.parse(requests[0].options.body as string)).toEqual({
			Query: `from "Orders" where Company = $company${'\n'}limit $n8nSkip, $n8nTake`,
			QueryParameters: { company: 'companies/1-A', n8nSkip: 0, n8nTake: 50 },
		});
		expect(output).toEqual(results.map((json) => ({ json, pairedItem: { item: 0 } })));
	});

	it('pairs results with their input item', async () => {
		const { output } = await execute({
			parameters: [queryItem('from Orders'), queryItem('from Orders')],
			respond: () => ({ Results: [order] }),
		});

		expect(output.map((item) => item.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
	});

	it('reports a RavenDB error with its HTTP code, message and failing item', async () => {
		const { error } = await executeFailure({
			parameters: [queryItem('from Orders'), queryItem('from Orders where (')],
			respond: (request) =>
				!(JSON.parse(request.body as string).Query as string).includes('where (')
					? { Results: [] }
					: httpResponse(500, {
							Type: 'Raven.Server.Documents.Queries.Parser.QueryParser+ParseException',
							Message: `1:20 Unable to parse WHERE clause${'\n'}Query: from Orders where (`,
						}),
		});

		expect(error).toBeInstanceOf(NodeApiError);
		expect(error).toMatchObject({
			httpCode: '500',
			message: '1:20 Unable to parse WHERE clause',
			description: 'Raven.Server.Documents.Queries.Parser.QueryParser+ParseException',
			context: { itemIndex: 1 },
		});
	});

	it('emits an error item when Continue On Fail is set', async () => {
		const { output } = await execute({
			parameters: [queryItem('from Orders'), queryItem('from Orders', '[1]')],
			continueOnFail: true,
			respond: () => ({ Results: [order] }),
		});

		expect(output).toEqual([
			{ json: order, pairedItem: { item: 0 } },
			{ json: { error: '"Query Parameters" must be a JSON object' }, pairedItem: { item: 1 } },
		]);
	});
});

describe('unknown operations', () => {
	it('rejects an operation the resource does not have', async () => {
		const { error } = await executeFailure({
			parameters: { resource: 'query', operation: 'get', database: resourceLocator('Northwind') },
		});

		expect(error).toMatchObject({ message: 'Unknown operation "get" for resource "query"' });
	});
});

describe('mutual TLS', () => {
	const parameters = queryItem('from Orders');

	it('attaches the client certificate as agentOptions when mTLS is enabled', async () => {
		const { requests } = await execute({
			parameters,
			credentials: {
				useMtls: true,
				caCertificate: 'CA PEM',
				clientCertificate: 'CERT PEM',
				clientPrivateKey: 'KEY PEM',
				privateKeyPassphrase: '',
			},
			respond: () => ({ Results: [] }),
		});

		expect(requests[0].options.agentOptions).toEqual({
			ca: 'CA PEM',
			cert: 'CERT PEM',
			key: 'KEY PEM',
			passphrase: undefined,
		});
	});

	it('sends no agentOptions when mTLS is disabled', async () => {
		const { requests } = await execute({ parameters, respond: () => ({ Results: [] }) });

		expect(requests[0].options).not.toHaveProperty('agentOptions');
	});
});
