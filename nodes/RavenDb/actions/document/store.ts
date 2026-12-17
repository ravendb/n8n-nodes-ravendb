import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { parseJsonObject } from '../../utils';

export interface DocumentToStore {
	document: IDataObject;
	collection: string;
}

function metadataCollection(document: IDataObject): string {
	const collection = (document['@metadata'] as IDataObject | undefined)?.['@collection'];
	return typeof collection === 'string' ? collection.trim() : '';
}

export function documentToStore(this: IExecuteFunctions, itemIndex: number): DocumentToStore {
	const document = parseJsonObject(
		this.getNode(),
		this.getNodeParameter('documentData', itemIndex),
		'Document Data',
		itemIndex,
	);
	const chosen = String(
		this.getNodeParameter('collection', itemIndex, '', { extractValue: true }) ?? '',
	).trim();
	const collection = chosen || metadataCollection(document);
	if (!collection) {
		throw new NodeOperationError(
			this.getNode(),
			'Set a Collection, or "@collection" under "@metadata" in the document data',
			{
				itemIndex,
				description:
					'A document without a collection lands in @empty, where queries on a collection never find it.',
			},
		);
	}

	const metadata = (document['@metadata'] ?? {}) as IDataObject;
	return {
		document: { ...document, '@metadata': { ...metadata, '@collection': collection } },
		collection,
	};
}

export function storedOutput(result: IDataObject): IDataObject {
	return {
		id: result['@id'],
		changeVector: result['@change-vector'],
		collection: result['@collection'],
		lastModified: result['@last-modified'],
	};
}
