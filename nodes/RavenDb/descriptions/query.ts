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
];
