import type { WriteOperation } from './batch';
import { documentWithCollection, generatedIdPrefix, storedOutput } from './store';

export const create: WriteOperation = {
	buildCommand(itemIndex) {
		const document = documentWithCollection.call(this, itemIndex);
		const id =
			String(this.getNodeParameter('documentId', itemIndex, '') ?? '').trim() ||
			generatedIdPrefix.call(this, document, itemIndex);
		return { Type: 'PUT', Id: id, Document: document, ChangeVector: '' };
	},
	toOutput: storedOutput,
};
