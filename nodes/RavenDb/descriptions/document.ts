import type { INodeProperties } from 'n8n-workflow';

import { batchSizeOption, changeVectorOption, collectionField } from './common';

const show = (operation: string[]) => ({ show: { resource: ['document'], operation } });

export const documentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['document'] } },
	options: [
		{
			name: 'Create',
			value: 'create',
			description: 'Store a new document; fails if a document with the same ID already exists',
			action: 'Create a document',
		},
		{
			name: 'Create or Update',
			value: 'upsert',
			description: 'Create a new record, or update the current one if it already exists (upsert)',
			action: 'Create or replace a document',
		},
		{
			name: 'Delete',
			value: 'delete',
			description: 'Permanently delete a document by its ID',
			action: 'Delete a document',
		},
		{
			name: 'Get',
			value: 'get',
			description: 'Load a document by its ID',
			action: 'Get a document',
		},
		{
			name: 'Patch',
			value: 'patch',
			description:
				'Run a JavaScript patch script that changes a document. The script is written in the workflow, not by an AI Agent.',
			action: 'Patch a document',
		},
	],
	default: 'get',
};

export const documentFields: INodeProperties[] = [
	{
		displayName: 'Document ID',
		name: 'documentId',
		type: 'string',
		default: '',
		placeholder: 'orders/1-A',
		description: 'ID of the document',
		required: true,
		displayOptions: show(['get', 'upsert', 'patch', 'delete']),
	},
	{
		displayName: 'Document ID',
		name: 'documentId',
		type: 'string',
		default: '',
		placeholder: 'orders/1-A',
		description:
			'ID for the new document. Leave empty to let RavenDB generate one from the collection name, such as orders/0000000000000000001-A.',
		displayOptions: show(['create']),
	},
	collectionField(
		['create', 'upsert'],
		'Collection to store the document in. Required unless the document data sets "@collection" under "@metadata"; a document without a collection is never found by queries on a collection.',
	),
	{
		displayName: 'Document Data',
		name: 'documentData',
		type: 'json',
		default: '{}',
		description:
			'The document as a JSON object. RavenDB metadata can be set under an "@metadata" key.',
		required: true,
		displayOptions: show(['create', 'upsert']),
	},
	{
		displayName: 'Patch Script',
		name: 'patchScript',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		placeholder: 'this.Total += args.amount;',
		description:
			'JavaScript run against the document. Use "this" for the document and "args" for the script parameters. It cannot come from $fromAI: let an AI Agent fill Script Parameters instead.',
		required: true,
		displayOptions: show(['patch']),
	},
	{
		displayName: 'Script Parameters',
		name: 'scriptParameters',
		type: 'json',
		default: '{}',
		description: 'JSON object of values the patch script reads as args.name',
		displayOptions: show(['patch']),
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(['get']),
		options: [
			{
				displayName: 'Return Empty Item If Missing',
				name: 'returnEmptyIfMissing',
				type: 'boolean',
				default: false,
				description:
					'Whether to output an empty item for a document that does not exist, instead of failing',
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(['create']),
		options: [batchSizeOption],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(['upsert', 'delete']),
		options: [batchSizeOption, changeVectorOption],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show(['patch']),
		options: [
			batchSizeOption,
			changeVectorOption,
			{
				displayName: 'Script If Missing',
				name: 'scriptIfMissing',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				placeholder: 'this.Total = args.amount;',
				description:
					'JavaScript run against an empty document when the document does not exist, creating it. Without it, a missing document is reported with status DocumentDoesNotExist.',
			},
		],
	},
];
