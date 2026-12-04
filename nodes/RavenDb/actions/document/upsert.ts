import { getRequiredString } from '../../utils';
import { changeVectorOf, type WriteOperation } from './batch';
import { documentWithCollection, storedOutput } from './store';

export const upsert: WriteOperation = {
	buildCommand(itemIndex) {
		return {
			Type: 'PUT',
			Id: getRequiredString.call(this, 'documentId', 'Document ID', itemIndex),
			Document: documentWithCollection.call(this, itemIndex),
			...changeVectorOf.call(this, itemIndex),
		};
	},
	toOutput: storedOutput,
};
