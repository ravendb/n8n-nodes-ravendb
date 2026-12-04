import type {
	IDataObject,
	IExecuteFunctions,
	INode,
	INodeExecutionData,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

export function parseJsonObject(
	node: INode,
	value: unknown,
	fieldName: string,
	itemIndex: number,
): IDataObject {
	let parsed = value;
	if (typeof value === 'string') {
		if (value.trim() === '') return {};
		try {
			parsed = JSON.parse(value);
		} catch {
			throw new NodeOperationError(node, `"${fieldName}" is not valid JSON`, { itemIndex });
		}
	}
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new NodeOperationError(node, `"${fieldName}" must be a JSON object`, { itemIndex });
	}
	return parsed as IDataObject;
}

export function unwrapResults(response: unknown): IDataObject[] | undefined {
	const results = (response as IDataObject | undefined)?.Results;
	return Array.isArray(results) ? (results as IDataObject[]) : undefined;
}

export function chunk<T>(values: T[], size: number): T[][] {
	const chunks: T[][] = [];
	for (let start = 0; start < values.length; start += size) {
		chunks.push(values.slice(start, start + size));
	}
	return chunks;
}

export function groupBy<T>(values: T[], key: (value: T) => string): Map<string, T[]> {
	const groups = new Map<string, T[]>();
	for (const value of values) {
		const group = groups.get(key(value));
		if (group) group.push(value);
		else groups.set(key(value), [value]);
	}
	return groups;
}

export function getDatabase(this: IExecuteFunctions, itemIndex: number): string {
	const database = String(
		this.getNodeParameter('database', itemIndex, '', { extractValue: true }) ?? '',
	).trim();
	if (!database) {
		throw new NodeOperationError(this.getNode(), 'Database is required', { itemIndex });
	}
	return database;
}

export function getRequiredString(
	this: IExecuteFunctions,
	name: string,
	label: string,
	itemIndex: number,
): string {
	const value = String(this.getNodeParameter(name, itemIndex, '') ?? '').trim();
	if (!value) {
		throw new NodeOperationError(this.getNode(), `${label} is required`, { itemIndex });
	}
	return value;
}

export function nodeErrorFor(this: IExecuteFunctions, error: unknown, itemIndex: number) {
	if (error instanceof NodeApiError) {
		error.context.itemIndex = itemIndex;
		return new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex });
	}
	if (error instanceof NodeOperationError) {
		return new NodeOperationError(this.getNode(), error, { itemIndex });
	}
	return new NodeApiError(this.getNode(), error as JsonObject, { itemIndex });
}

export function errorItem(error: unknown, itemIndex: number): INodeExecutionData {
	return { json: { error: (error as Error).message }, pairedItem: { item: itemIndex } };
}
