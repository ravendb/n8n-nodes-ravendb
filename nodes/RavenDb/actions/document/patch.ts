import { assertNotFromAi } from '../../aiAgent';
import { getRequiredString, parseJsonObject } from '../../utils';
import { changeVectorOf, type WriteOperation } from './batch';

export const patch: WriteOperation = {
	buildCommand(itemIndex) {
		assertNotFromAi.call(this, 'patchScript', 'Patch Script', itemIndex);
		assertNotFromAi.call(this, 'options.scriptIfMissing', 'Script If Missing', itemIndex);
		const values = parseJsonObject(
			this.getNode(),
			this.getNodeParameter('scriptParameters', itemIndex, {}),
			'Script Parameters',
			itemIndex,
		);
		const scriptIfMissing = String(
			this.getNodeParameter('options.scriptIfMissing', itemIndex, '') ?? '',
		).trim();

		return {
			Type: 'PATCH',
			Id: getRequiredString.call(this, 'documentId', 'Document ID', itemIndex),
			Patch: {
				Script: getRequiredString.call(this, 'patchScript', 'Patch Script', itemIndex),
				Values: values,
			},
			...(scriptIfMissing ? { PatchIfMissing: { Script: scriptIfMissing, Values: values } } : {}),
			...changeVectorOf.call(this, itemIndex),
		};
	},
	toOutput(result) {
		return {
			id: result.Id,
			status: result.PatchStatus,
			...(result.ChangeVector
				? { changeVector: result.ChangeVector, lastModified: result.LastModified }
				: {}),
		};
	},
};
