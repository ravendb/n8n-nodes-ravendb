import type { WriteOperation } from './batch';
import { documentToStore, storedOutput } from './store';

export const create: WriteOperation = {
	buildCommand(itemIndex) {
		const { document, collection } = documentToStore.call(this, itemIndex);
		const id =
			String(this.getNodeParameter('documentId', itemIndex, '') ?? '').trim() ||
			`${collection.toLowerCase()}/`;
		return { Type: 'PUT', Id: id, Document: document, ChangeVector: '' };
	},
	toOutput: storedOutput,
};
