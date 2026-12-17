import { beforeAll, describe, expect, it } from 'vitest';

import { db, putDocument, uniqueName, type RavenDbError, type StoredDocument } from './client';

interface QueryResult {
	TotalResults: number;
	SkippedResults: number;
	Results: StoredDocument[];
	Includes: Record<string, unknown>;
}

const orders = uniqueName('Orders');
const companies = uniqueName('Companies');

async function query(rql: string, parameters: Record<string, unknown> = {}) {
	return await db<QueryResult & RavenDbError>('POST', '/queries', {
		body: { Query: rql, QueryParameters: parameters, WaitForNonStaleResults: true },
	});
}

async function allPages(rql: string, take: number) {
	const seen: StoredDocument[] = [];
	let skip = 0;
	for (;;) {
		const page = await query(`${rql}\nlimit $skip, $take`, { skip, take });
		expect(page.status).toBe(200);
		seen.push(...page.body.Results);
		if (page.body.Results.length < take) return seen;
		skip += page.body.Results.length + page.body.SkippedResults;
	}
}

beforeAll(async () => {
	await putDocument(`${companies}/1`, companies, { Name: 'First' });
	const owners = ['1', '1', '2', '2', '3'];
	for (const [index, owner] of owners.entries()) {
		await putDocument(`${orders}/${index + 1}`, orders, {
			Company: `${companies}/${owner}`,
			Total: index + 1,
		});
	}
});

describe('RQL limit clause', () => {
	it('can follow an include clause', async () => {
		const response = await query(`from "${orders}" order by Total include Company\nlimit 1`);

		expect(response.status).toBe(200);
		expect(response.body.Results).toHaveLength(1);
		expect(Object.keys(response.body.Includes)).toEqual([`${companies}/1`]);
	});

	it('can follow a trailing line comment when it starts on a new line', async () => {
		const response = await query(`from "${orders}" // newest first\nlimit 2`);

		expect(response.body.Results).toHaveLength(2);
	});

	it('cannot appear twice, so the node must not add one to a query that has one', async () => {
		const response = await query(`from "${orders}" limit 3\nlimit 1`);

		expect(response.status).toBe(500);
		expect(response.body.Type).toBe(
			'Raven.Server.Documents.Queries.Parser.QueryParser+ParseException',
		);
	});
});

describe('paging with SkippedResults', () => {
	it('pages select distinct without repeats when each page starts after the skipped results', async () => {
		const results = await allPages(`from "${orders}" order by Total select distinct Company`, 2);

		expect(results.map((result) => result.Company)).toEqual([
			`${companies}/1`,
			`${companies}/2`,
			`${companies}/3`,
		]);
	});

	it('pages a filter clause without repeats or gaps the same way', async () => {
		const results = await allPages(`from "${orders}" order by Total filter Total > 1`, 2);

		expect(results.map((result) => result.Total)).toEqual([2, 3, 4, 5]);
	});
});
