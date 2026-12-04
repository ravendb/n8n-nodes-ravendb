import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { parseJsonObject } from '../../utils';

export function documentWithCollection(this: IExecuteFunctions, itemIndex: number): IDataObject {
	const document = parseJsonObject(
		this.getNode(),
		this.getNodeParameter('documentData', itemIndex),
		'Document Data',
		itemIndex,
	);
	const collection = String(
		this.getNodeParameter('collection', itemIndex, '', { extractValue: true }) ?? '',
	).trim();
	if (!collection) return document;

	const metadata = (document['@metadata'] ?? {}) as IDataObject;
	return { ...document, '@metadata': { ...metadata, '@collection': collection } };
}

export function collectionOf(document: IDataObject): string | undefined {
	const collection = (document['@metadata'] as IDataObject | undefined)?.['@collection'];
	return typeof collection === 'string' && collection.trim() ? collection.trim() : undefined;
}

export function storedOutput(result: IDataObject): IDataObject {
	return {
		id: result['@id'],
		changeVector: result['@change-vector'],
		collection: result['@collection'],
		lastModified: result['@last-modified'],
	};
}

export function generatedIdPrefix(
	this: IExecuteFunctions,
	document: IDataObject,
	itemIndex: number,
): string {
	const collection = collectionOf(document);
	if (!collection) {
		throw new NodeOperationError(
			this.getNode(),
			'Set a Document ID or a Collection, so RavenDB can generate an ID',
			{ itemIndex },
		);
	}
	return `${collection.toLowerCase()}/`;
}
