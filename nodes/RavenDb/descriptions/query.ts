import type { INodeProperties } from 'n8n-workflow';

export const queryOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['query'] } },
	options: [
		{
			name: 'Run Query',
			value: 'run',
			description: 'Run an RQL query',
			action: 'Run an RQL query',
		},
	],
	default: 'run',
};

export const queryFields: INodeProperties[] = [
	{
		displayName: 'RQL Query',
		name: 'query',
		type: 'string',
		typeOptions: { rows: 4 },
		default: 'from "Orders"',
		placeholder: 'from "Orders" where Company = $company',
		description:
			'RavenDB Query Language (RQL) statement to run. See docs.ravendb.net for RQL syntax.',
		required: true,
		displayOptions: { show: { resource: ['query'], operation: ['run'] } },
	},
	{
		displayName: 'Query Parameters',
		name: 'queryParameters',
		type: 'json',
		default: '{}',
		description: 'JSON object of parameters referenced in the RQL query as $paramName',
		displayOptions: { show: { resource: ['query'], operation: ['run'] } },
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['query'], operation: ['run'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['query'], operation: ['run'], returnAll: [false] } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['query'], operation: ['run'] } },
		options: [
			{
				displayName: 'Wait For Non-Stale Results',
				name: 'waitForNonStaleResults',
				type: 'boolean',
				default: false,
				description:
					'Whether to wait until the index has caught up with recent writes before answering. Without it, a query right after a write can miss that write.',
			},
		],
	},
];
