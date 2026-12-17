import type { IDataObject, IHttpRequestOptions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { hasLimitClause, pageSize } from '../../nodes/RavenDb/actions/query/run';
import { resourceLocator } from './helpers/executeFunctions';
import { execute } from './helpers/node';

interface QueryBody {
	Query: string;
	QueryParameters: IDataObject;
	WaitForNonStaleResults?: boolean;
}

const queryBody = (request: IHttpRequestOptions) => JSON.parse(request.body as string) as QueryBody;

function fakeRavenDb(count: number, skippedPerPage = 0) {
	const documents = Array.from({ length: count }, (_, index) => ({ Number: index }));
	return (request: IHttpRequestOptions) => {
		const { QueryParameters } = queryBody(request);
		const skip = Number(QueryParameters.n8nSkip ?? 0);
		const take = Number(QueryParameters.n8nTake ?? count);
		const page = documents.slice(skip, skip + take);
		return { Results: page, TotalResults: count, SkippedResults: page.length ? skippedPerPage : 0 };
	};
}

const queryItem = (parameters: IDataObject = {}): IDataObject => ({
	resource: 'query',
	operation: 'run',
	database: resourceLocator('Northwind'),
	query: 'from "Orders"',
	queryParameters: '{}',
	...parameters,
});

const pages = (requests: Array<{ options: IHttpRequestOptions }>) =>
	requests.map((request) => {
		const { QueryParameters } = queryBody(request.options);
		return [QueryParameters.n8nSkip, QueryParameters.n8nTake];
	});

describe('query paging', () => {
	it('returns up to Limit results by default, appending the limit on its own line', async () => {
		const { output, requests } = await execute({
			parameters: queryItem({ query: 'from "Orders" // all of them', limit: 50 }),
			respond: fakeRavenDb(200),
		});

		expect(queryBody(requests[0].options).Query).toBe(
			'from "Orders" // all of them\nlimit $n8nSkip, $n8nTake',
		);
		expect(pages(requests)).toEqual([[0, 50]]);
		expect(output).toHaveLength(50);
	});

	it('requests pages of at most the page size until it reaches Limit', async () => {
		const { output, requests } = await execute({
			parameters: queryItem({ limit: 1500 }),
			respond: fakeRavenDb(5000),
		});

		expect(pages(requests)).toEqual([
			[0, pageSize],
			[pageSize, 1500 - pageSize],
		]);
		expect(output).toHaveLength(1500);
	});

	it('requests pages until a short page when Return All is on', async () => {
		const { output, requests } = await execute({
			parameters: queryItem({ returnAll: true }),
			respond: fakeRavenDb(2500),
		});

		expect(pages(requests)).toEqual([
			[0, pageSize],
			[pageSize, pageSize],
			[2 * pageSize, pageSize],
		]);
		expect(output).toHaveLength(2500);
		expect(output.at(-1)).toEqual({ json: { Number: 2499 }, pairedItem: { item: 0 } });
	});

	it('stops after an empty page when the results end exactly on a page boundary', async () => {
		const { output, requests } = await execute({
			parameters: queryItem({ returnAll: true }),
			respond: fakeRavenDb(pageSize),
		});

		expect(pages(requests)).toEqual([
			[0, pageSize],
			[pageSize, pageSize],
		]);
		expect(output).toHaveLength(pageSize);
	});

	it('starts each page after the results RavenDB skipped, as select distinct and filter need', async () => {
		const { requests } = await execute({
			parameters: queryItem({ returnAll: true }),
			respond: fakeRavenDb(3000, 7),
		});

		expect(pages(requests).map(([skip]) => skip)).toEqual([0, pageSize + 7, 2 * (pageSize + 7)]);
	});

	it('keeps the user parameters and adds its own', async () => {
		const { requests } = await execute({
			parameters: queryItem({
				query: 'from "Orders" where Company = $company',
				queryParameters: '{"company": "companies/1-A"}',
			}),
			respond: fakeRavenDb(1),
		});

		expect(queryBody(requests[0].options).QueryParameters).toEqual({
			company: 'companies/1-A',
			n8nSkip: 0,
			n8nTake: 50,
		});
	});

	it('sends a query that has its own limit clause once, unchanged, and caps it at Limit', async () => {
		const { output, requests } = await execute({
			parameters: queryItem({ query: 'from "Orders" limit 100', limit: 10 }),
			respond: fakeRavenDb(100),
		});

		expect(requests).toHaveLength(1);
		expect(queryBody(requests[0].options)).toEqual({
			Query: 'from "Orders" limit 100',
			QueryParameters: {},
		});
		expect(output).toHaveLength(10);
	});

	it('asks RavenDB to wait for non-stale results on every page when the option is on', async () => {
		const { requests } = await execute({
			parameters: queryItem({ returnAll: true, options: { waitForNonStaleResults: true } }),
			respond: fakeRavenDb(1500),
		});

		expect(requests.map((request) => queryBody(request.options).WaitForNonStaleResults)).toEqual([
			true,
			true,
		]);
	});
});

describe('hasLimitClause', () => {
	it.each([
		'from Orders limit 10',
		'from Orders LIMIT $take',
		'from Orders limit 5, 10',
		'from Orders limit 10 offset 5',
		'from Orders include Company limit 1',
	])('finds the limit clause in %s', (query) => {
		expect(hasLimitClause(query)).toBe(true);
	});

	it.each([
		'from Orders',
		"from Orders where Name = 'limit 10'",
		'from Orders where Name = "no limit 5"',
		'from Orders // limit 10',
		'from Orders /* limit 10 */',
		'from Orders filter Total > 1 filter_limit 10',
		'from Orders where Limit = 5',
	])('finds no limit clause in %s', (query) => {
		expect(hasLimitClause(query)).toBe(false);
	});
});
