import type { INodeProperties } from 'n8n-workflow';

export const databaseField: INodeProperties = {
	displayName: 'Database',
	name: 'database',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The RavenDB database to work in',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: { searchListMethod: 'searchDatabases', searchable: true },
		},
		{
			displayName: 'By Name',
			name: 'name',
			type: 'string',
			placeholder: 'Northwind',
		},
	],
};

export function collectionField(operations: string[], description: string): INodeProperties {
	return {
		displayName: 'Collection',
		name: 'collection',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		description,
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: 'searchCollections', searchable: true },
			},
			{
				displayName: 'By Name',
				name: 'name',
				type: 'string',
				placeholder: 'Orders',
			},
		],
		displayOptions: { show: { resource: ['document'], operation: operations } },
	};
}

export const changeVectorOption: INodeProperties = {
	displayName: 'Change Vector',
	name: 'changeVector',
	type: 'string',
	default: '',
	placeholder: 'A:1234-abcdefghijklmnopqrstuv',
	description:
		"Only write if the document's current change vector matches this one, so a change someone else made in the meantime is not overwritten. Use the @change-vector a Get returned.",
};

export const batchSizeOption: INodeProperties = {
	displayName: 'Batch Size',
	name: 'batchSize',
	type: 'number',
	typeOptions: { minValue: 1 },
	default: 1000,
	description:
		'How many input items to send to RavenDB in one request. Each request is a transaction: if one item fails, none of the items in that request are written. With Continue On Fail, a failed request is sent again one item at a time.',
};
