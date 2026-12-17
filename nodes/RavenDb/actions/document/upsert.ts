import { getRequiredString } from '../../utils';
import { changeVectorOf, type WriteOperation } from './batch';
import { documentToStore, storedOutput } from './store';

export const upsert: WriteOperation = {
	buildCommand(itemIndex) {
		return {
			Type: 'PUT',
			Id: getRequiredString.call(this, 'documentId', 'Document ID', itemIndex),
			Document: documentToStore.call(this, itemIndex).document,
			...changeVectorOf.call(this, itemIndex),
		};
	},
	toOutput: storedOutput,
};
