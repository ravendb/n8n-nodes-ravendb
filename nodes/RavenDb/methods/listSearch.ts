import type { ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';

import { ravenDbRequest } from '../transport/request';

function matching(names: string[], filter?: string): INodeListSearchResult {
	const needle = filter?.trim().toLowerCase();
	return {
		results: names
			.filter((name) => !needle || name.toLowerCase().includes(needle))
			.sort((a, b) => a.localeCompare(b))
			.map((name) => ({ name, value: name })),
	};
}

export async function searchDatabases(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const response = (await ravenDbRequest.call(this, {
		method: 'GET',
		path: '/databases',
		qs: { namesOnly: true },
	})) as { Databases?: string[] } | undefined;
	return matching(response?.Databases ?? [], filter);
}

export async function searchCollections(
	this: ILoadOptionsFunctions,
	filter?: string,
): Promise<INodeListSearchResult> {
	const database = String(
		this.getCurrentNodeParameter('database', { extractValue: true }) ?? '',
	).trim();
	if (!database) return { results: [] };

	const response = (await ravenDbRequest.call(this, {
		method: 'GET',
		database,
		path: '/collections/stats',
	})) as { Collections?: Record<string, number> } | undefined;
	const names = Object.keys(response?.Collections ?? {}).filter((name) => !name.startsWith('@'));
	return matching(names, filter);
}
