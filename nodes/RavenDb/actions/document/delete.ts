import { getRequiredString } from '../../utils';
import { changeVectorOf, type WriteOperation } from './batch';

export const deleteDocument: WriteOperation = {
	buildCommand(itemIndex) {
		return {
			Type: 'DELETE',
			Id: getRequiredString.call(this, 'documentId', 'Document ID', itemIndex),
			...changeVectorOf.call(this, itemIndex),
		};
	},
	toOutput(result) {
		return { id: result.Id, deleted: result.Deleted === true };
	},
};
