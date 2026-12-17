import { describe, expect, it } from 'vitest';

import { searchCollections, searchDatabases } from '../../nodes/RavenDb/methods/listSearch';
import { createLoadOptionsFunctions, resourceLocator } from './helpers/executeFunctions';

describe('searchDatabases', () => {
	it('lists the database names sorted, filtered case-insensitively', async () => {
		const { context, requests } = createLoadOptionsFunctions({
			parameters: {},
			respond: () => ({ Databases: ['Sales', 'northwind', 'Archive', 'NorthwindTest'] }),
		});

		const result = await searchDatabases.call(context, 'NORTH');

		expect(requests[0].options).toMatchObject({ url: '/databases', qs: { namesOnly: true } });
		expect(result).toEqual({
			results: [
				{ name: 'northwind', value: 'northwind' },
				{ name: 'NorthwindTest', value: 'NorthwindTest' },
			],
		});
	});
});

describe('searchCollections', () => {
	it('lists the collections of the chosen database, without system collections', async () => {
		const { context, requests } = createLoadOptionsFunctions({
			parameters: { database: resourceLocator('Northwind') },
			respond: () => ({ Collections: { Orders: 830, '@hilo': 3, Companies: 91, '@empty': 1 } }),
		});

		const result = await searchCollections.call(context);

		expect(requests[0].options.url).toBe('/databases/Northwind/collections/stats');
		expect(result.results.map((item) => item.value)).toEqual(['Companies', 'Orders']);
	});

	it('returns nothing until a database is chosen', async () => {
		const { context, requests } = createLoadOptionsFunctions({
			parameters: { database: resourceLocator('') },
		});

		await expect(searchCollections.call(context)).resolves.toEqual({ results: [] });
		expect(requests).toHaveLength(0);
	});
});
