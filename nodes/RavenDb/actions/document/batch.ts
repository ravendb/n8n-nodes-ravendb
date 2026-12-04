import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { ravenDbRequest } from '../../transport/request';
import { chunk, errorItem, getDatabase, groupBy, nodeErrorFor, unwrapResults } from '../../utils';

export interface BatchCommand extends IDataObject {
	Type: 'PUT' | 'PATCH' | 'DELETE';
	Id: string;
}

export interface WriteOperation {
	buildCommand(this: IExecuteFunctions, itemIndex: number): BatchCommand;
	toOutput(result: IDataObject): IDataObject;
}

interface PendingCommand {
	itemIndex: number;
	database: string;
	command: BatchCommand;
}

const defaultBatchSize = 1000;

function batchSize(this: IExecuteFunctions) {
	const value = Number(this.getNodeParameter('options.batchSize', 0, defaultBatchSize));
	return Number.isFinite(value) && value >= 1 ? Math.floor(value) : defaultBatchSize;
}

export function changeVectorOf(this: IExecuteFunctions, itemIndex: number) {
	const value = String(this.getNodeParameter('options.changeVector', itemIndex, '') ?? '').trim();
	return value ? { ChangeVector: value } : {};
}

export async function executeWrites(
	this: IExecuteFunctions,
	operation: WriteOperation,
): Promise<INodeExecutionData[]> {
	const items = this.getInputData();
	const output: Array<INodeExecutionData | undefined> = new Array(items.length);
	const pending: PendingCommand[] = [];

	for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
		try {
			pending.push({
				itemIndex,
				database: getDatabase.call(this, itemIndex),
				command: operation.buildCommand.call(this, itemIndex),
			});
		} catch (error) {
			if (!this.continueOnFail()) throw nodeErrorFor.call(this, error, itemIndex);
			output[itemIndex] = errorItem(error, itemIndex);
		}
	}

	for (const [database, group] of groupBy(pending, (entry) => entry.database)) {
		for (const batch of chunk(group, batchSize.call(this))) {
			try {
				const response = await ravenDbRequest.call(this, {
					method: 'POST',
					database,
					path: '/bulk_docs',
					body: { Commands: batch.map((entry) => entry.command) },
				});
				const results = unwrapResults(response) ?? [];
				batch.forEach((entry, index) => {
					output[entry.itemIndex] = {
						json: operation.toOutput(results[index] ?? {}),
						pairedItem: { item: entry.itemIndex },
					};
				});
			} catch (error) {
				if (!this.continueOnFail()) throw nodeErrorFor.call(this, error, batch[0].itemIndex);
				for (const entry of batch) output[entry.itemIndex] = errorItem(error, entry.itemIndex);
			}
		}
	}

	return output.filter((item): item is INodeExecutionData => item !== undefined);
}
