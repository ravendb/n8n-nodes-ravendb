import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { executeWrites, type WriteOperation } from './actions/document/batch';
import { create } from './actions/document/create';
import { deleteDocument } from './actions/document/delete';
import { getDocuments } from './actions/document/get';
import { patch } from './actions/document/patch';
import { upsert } from './actions/document/upsert';
import { runQueries } from './actions/query/run';
import { allowFromAiAgentField, assertAllowedForAiAgent } from './aiAgent';
import { databaseField } from './descriptions/common';
import { documentFields, documentOperations } from './descriptions/document';
import { queryFields, queryOperations } from './descriptions/query';
import { searchCollections, searchDatabases } from './methods/listSearch';
import { ravenDbApiTest } from './transport/credentialTest';

const writeOperations: Record<string, WriteOperation> = {
	create,
	upsert,
	patch,
	delete: deleteDocument,
};

export class RavenDb implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'RavenDB',
		name: 'ravenDb',
		icon: { light: 'file:ravendb.svg', dark: 'file:ravendb.dark.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Read, write, and query documents in a RavenDB database',
		defaults: {
			name: 'RavenDB',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'ravenDbApi',
				required: true,
				testedBy: 'ravenDbApiTest',
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Document', value: 'document' },
					{ name: 'Query', value: 'query' },
				],
				default: 'document',
			},
			documentOperations,
			queryOperations,
			databaseField,
			allowFromAiAgentField,
			...documentFields,
			...queryFields,
		],
	};

	methods = {
		credentialTest: { ravenDbApiTest },
		listSearch: { searchDatabases, searchCollections },
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		assertAllowedForAiAgent.call(this, resource, operation);

		if (resource === 'query' && operation === 'run') {
			return [await runQueries.call(this)];
		}

		if (resource === 'document') {
			if (operation === 'get') return [await getDocuments.call(this)];

			const writeOperation = writeOperations[operation];
			if (writeOperation) return [await executeWrites.call(this, writeOperation)];
		}

		throw new NodeOperationError(
			this.getNode(),
			`Unknown operation "${operation}" for resource "${resource}"`,
		);
	}
}
