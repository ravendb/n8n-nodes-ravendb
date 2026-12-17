import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { ravenDbRequest } from '../../transport/request';
import { errorItem, getDatabase, nodeErrorFor, parseJsonObject, unwrapResults } from '../../utils';

export async function runQueries(this: IExecuteFunctions): Promise<INodeExecutionData[]> {
	const items = this.getInputData();
	const output: INodeExecutionData[] = [];

	for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
		try {
			const database = getDatabase.call(this, itemIndex);
			const query = this.getNodeParameter('query', itemIndex) as string;
			const queryParameters = parseJsonObject(
				this.getNode(),
				this.getNodeParameter('queryParameters', itemIndex, {}),
				'Query Parameters',
				itemIndex,
			);

			const response = await ravenDbRequest.call(this, {
				method: 'POST',
				database,
				path: '/queries',
				body: { Query: query, QueryParameters: queryParameters },
			});
			for (const result of unwrapResults(response) ?? []) {
				output.push({ json: result, pairedItem: { item: itemIndex } });
			}
		} catch (error) {
			if (!this.continueOnFail()) throw nodeErrorFor.call(this, error, itemIndex);
			output.push(errorItem(error, itemIndex));
		}
	}

	return output;
}
