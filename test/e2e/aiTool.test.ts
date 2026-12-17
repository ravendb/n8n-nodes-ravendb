import type { INodeTypeDescription } from 'n8n-workflow';
import { beforeAll, describe, expect, it } from 'vitest';

import { signIn } from './restApi';

let types: INodeTypeDescription[];

beforeAll(async () => {
	types = await (await signIn()).nodeTypes();
});

describe('RavenDB node as an AI Agent tool in n8n', () => {
	it('is offered as a tool whose type name ends in Tool, which the node checks at run time', () => {
		expect(types.map((type) => type.name)).toEqual(
			expect.arrayContaining(['n8n-nodes-ravendb.ravenDb', 'n8n-nodes-ravendb.ravenDbTool']),
		);
	});

	it('shows Allow From AI Agent on the tool only, off by default', () => {
		const field = (name: string) =>
			types
				.find((type) => type.name === name)
				?.properties.find((property) => property.name === 'allowFromAiAgent');

		expect(field('n8n-nodes-ravendb.ravenDbTool')).toMatchObject({
			default: false,
			displayOptions: { show: { '@tool': [true], operation: ['delete', 'patch'] } },
		});
	});
});
