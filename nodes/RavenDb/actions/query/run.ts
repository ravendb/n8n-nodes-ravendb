import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { ravenDbRequest } from '../../transport/request';
import { errorItem, getDatabase, nodeErrorFor, parseJsonObject, unwrapResults } from '../../utils';

export const pageSize = 1024;

const skipParameter = 'n8nSkip';
const takeParameter = 'n8nTake';

interface QueryPage {
	results: IDataObject[];
	skippedResults: number;
}

export function hasLimitClause(query: string) {
	const code = query
		.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, '')
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/\/\/.*$/gm, '');
	return /\blimit\s+(\$\w+|\d+)/i.test(code);
}

async function fetchPage(
	this: IExecuteFunctions,
	database: string,
	body: IDataObject,
): Promise<QueryPage> {
	const response = (await ravenDbRequest.call(this, {
		method: 'POST',
		database,
		path: '/queries',
		body,
	})) as IDataObject | undefined;
	return {
		results: unwrapResults(response) ?? [],
		skippedResults: Number(response?.SkippedResults ?? 0) || 0,
	};
}

async function runQuery(this: IExecuteFunctions, itemIndex: number): Promise<IDataObject[]> {
	const database = getDatabase.call(this, itemIndex);
	const query = (this.getNodeParameter('query', itemIndex) as string).trim();
	const queryParameters = parseJsonObject(
		this.getNode(),
		this.getNodeParameter('queryParameters', itemIndex, {}),
		'Query Parameters',
		itemIndex,
	);
	const returnAll = this.getNodeParameter('returnAll', itemIndex, false) as boolean;
	const limit = returnAll
		? Infinity
		: Math.max(1, Number(this.getNodeParameter('limit', itemIndex, 50)) || 50);
	const waitForNonStaleResults = this.getNodeParameter(
		'options.waitForNonStaleResults',
		itemIndex,
		false,
	) as boolean;
	const staleness = waitForNonStaleResults ? { WaitForNonStaleResults: true } : {};

	if (hasLimitClause(query)) {
		const page = await fetchPage.call(this, database, {
			Query: query,
			QueryParameters: queryParameters,
			...staleness,
		});
		return page.results.slice(0, limit);
	}

	const results: IDataObject[] = [];
	let skip = 0;
	while (results.length < limit) {
		const take = Math.min(pageSize, limit - results.length);
		const page = await fetchPage.call(this, database, {
			Query: `${query}\nlimit $${skipParameter}, $${takeParameter}`,
			QueryParameters: { ...queryParameters, [skipParameter]: skip, [takeParameter]: take },
			...staleness,
		});
		results.push(...page.results);
		if (page.results.length < take) break;
		skip += page.results.length + page.skippedResults;
	}
	return results;
}

export async function runQueries(this: IExecuteFunctions): Promise<INodeExecutionData[]> {
	const items = this.getInputData();
	const output: INodeExecutionData[] = [];

	for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
		try {
			for (const result of await runQuery.call(this, itemIndex)) {
				output.push({ json: result, pairedItem: { item: itemIndex } });
			}
		} catch (error) {
			if (!this.continueOnFail()) throw nodeErrorFor.call(this, error, itemIndex);
			output.push(errorItem(error, itemIndex));
		}
	}

	return output;
}
