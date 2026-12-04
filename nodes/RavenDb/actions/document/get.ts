import type { IDataObject, IExecuteFunctions, INodeExecutionData, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { ravenDbRequest } from '../../transport/request';
import {
	chunk,
	errorItem,
	getDatabase,
	getRequiredString,
	groupBy,
	nodeErrorFor,
	unwrapResults,
} from '../../utils';

const idsPerRequest = 100;

interface PendingLoad {
	itemIndex: number;
	database: string;
	id: string;
}

async function load(this: IExecuteFunctions, database: string, ids: string[]) {
	const query = ids.map((id) => `id=${encodeURIComponent(id)}`).join('&');
	let response;
	try {
		response = await ravenDbRequest.call(this, {
			method: 'GET',
			database,
			path: `/docs?${query}`,
		});
	} catch (error) {
		if (error instanceof NodeApiError && error.httpCode === '404') {
			return new Map(ids.map((id) => [id, null]));
		}
		throw new NodeApiError(this.getNode(), error as JsonObject);
	}
	const results = unwrapResults(response) ?? [];
	return new Map(ids.map((id, index) => [id, (results[index] as IDataObject | null) ?? null]));
}

export async function getDocuments(this: IExecuteFunctions): Promise<INodeExecutionData[]> {
	const items = this.getInputData();
	const output: Array<INodeExecutionData | undefined> = new Array(items.length);
	const pending: PendingLoad[] = [];

	const fail = (error: unknown, itemIndex: number) => {
		if (!this.continueOnFail()) throw nodeErrorFor.call(this, error, itemIndex);
		output[itemIndex] = errorItem(error, itemIndex);
	};

	for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
		try {
			pending.push({
				itemIndex,
				database: getDatabase.call(this, itemIndex),
				id: getRequiredString.call(this, 'documentId', 'Document ID', itemIndex),
			});
		} catch (error) {
			fail(error, itemIndex);
		}
	}

	for (const [database, group] of groupBy(pending, (entry) => entry.database)) {
		const documents = new Map<string, IDataObject | null>();
		for (const ids of chunk([...new Set(group.map((entry) => entry.id))], idsPerRequest)) {
			try {
				for (const [id, document] of await load.call(this, database, ids)) {
					documents.set(id, document);
				}
			} catch (error) {
				for (const entry of group.filter((candidate) => ids.includes(candidate.id))) {
					fail(error, entry.itemIndex);
				}
			}
		}

		for (const { itemIndex, id } of group) {
			if (output[itemIndex] !== undefined || !documents.has(id)) continue;
			const document = documents.get(id);
			if (document) {
				output[itemIndex] = { json: document, pairedItem: { item: itemIndex } };
			} else if (this.getNodeParameter('options.returnEmptyIfMissing', itemIndex, false)) {
				output[itemIndex] = { json: {}, pairedItem: { item: itemIndex } };
			} else {
				fail(
					new NodeOperationError(
						this.getNode(),
						`Document "${id}" does not exist in database "${database}"`,
						{ itemIndex },
					),
					itemIndex,
				);
			}
		}
	}

	return output.filter((item): item is INodeExecutionData => item !== undefined);
}
