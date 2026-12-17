import type { IDataObject } from 'n8n-workflow';

import { RavenDb } from '../../../nodes/RavenDb/RavenDb.node';
import {
	createExecuteFunctions,
	resourceLocator,
	type ExecuteFunctionsOptions,
} from './executeFunctions';

export const node = new RavenDb();

export async function execute(options: ExecuteFunctionsOptions) {
	const { context, requests } = createExecuteFunctions(options);
	const [output] = await node.execute.call(context);
	return { output, requests };
}

export async function executeFailure(options: ExecuteFunctionsOptions) {
	const { context, requests } = createExecuteFunctions(options);
	const error = await node.execute.call(context).then(
		() => {
			throw new Error('Expected the node to fail');
		},
		(thrown: unknown) => thrown,
	);
	return { error, requests };
}

export function documentItem(operation: string, parameters: IDataObject = {}): IDataObject {
	return {
		resource: 'document',
		operation,
		database: resourceLocator('Northwind'),
		...parameters,
	};
}

export function bulkCommands(body: unknown): IDataObject[] {
	return (JSON.parse(body as string) as { Commands: IDataObject[] }).Commands;
}
