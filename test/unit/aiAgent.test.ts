import type { IDataObject, INodeParameters } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { allowFromAiAgentField } from '../../nodes/RavenDb/aiAgent';
import { RavenDb } from '../../nodes/RavenDb/RavenDb.node';
import { bulkCommands, documentItem, execute, executeFailure } from './helpers/node';

const asTool = (parameters: INodeParameters = {}) => ({
	type: 'n8n-nodes-ravendb.ravenDbTool',
	parameters,
});

const respondToBatch = (request: { body?: unknown }) => ({
	Results: bulkCommands(request.body).map((command) => ({
		Type: command.Type,
		Id: command.Id,
		'@id': command.Id,
		Deleted: true,
		PatchStatus: 'Patched',
	})),
});

describe('RavenDB node as an AI Agent tool', () => {
	it.each([
		['delete', 'Deleting documents is turned off for AI Agents', {}],
		['patch', 'Running patch scripts is turned off for AI Agents', { patchScript: 'this.X = 1;' }],
	])('refuses %s unless Allow From AI Agent is on', async (operation, message, parameters) => {
		const { error, requests } = await executeFailure({
			parameters: documentItem(operation, { documentId: 'orders/1', ...parameters }),
			node: asTool(),
		});

		expect(error).toBeInstanceOf(NodeOperationError);
		expect(error).toMatchObject({
			message,
			description: expect.stringContaining('Allow From AI Agent'),
		});
		expect(requests).toHaveLength(0);
	});

	it('deletes when Allow From AI Agent is on', async () => {
		const { output } = await execute({
			parameters: documentItem('delete', { documentId: 'orders/1', allowFromAiAgent: true }),
			node: asTool(),
			respond: respondToBatch,
		});

		expect(output[0].json).toEqual({ id: 'orders/1', deleted: true });
	});

	it.each([
		['get', {}],
		['upsert', { documentData: '{"@metadata": {"@collection": "Orders"}}' }],
	])('lets the agent %s without the switch', async (operation, parameters: IDataObject) => {
		const { requests } = await execute({
			parameters: documentItem(operation, { documentId: 'orders/1', ...parameters }),
			node: asTool(),
			respond: (request) =>
				request.method === 'GET' ? { Results: [{ '@metadata': {} }] } : respondToBatch(request),
		});

		expect(requests).toHaveLength(1);
	});

	it('leaves ordinary workflows alone', async () => {
		const { output } = await execute({
			parameters: documentItem('delete', { documentId: 'orders/1' }),
			respond: respondToBatch,
		});

		expect(output[0].json).toEqual({ id: 'orders/1', deleted: true });
	});

	it('shows the switch only on the tool, for Delete and Patch', () => {
		expect(new RavenDb().description.properties).toContainEqual(allowFromAiAgentField);
		expect(allowFromAiAgentField.displayOptions?.show).toEqual({
			'@tool': [true],
			resource: ['document'],
			operation: ['delete', 'patch'],
		});
	});
});

describe('patch scripts from $fromAI', () => {
	it.each([
		['Patch Script', { patchScript: "={{ $fromAI('script', 'JavaScript to run', 'string') }}" }],
		[
			'Script If Missing',
			{
				patchScript: 'this.X = 1;',
				options: { scriptIfMissing: "={{ /*n8n-auto-generated-fromAI-override*/ $fromAi('s') }}" },
			},
		],
	])('refuses a %s the model writes, even when the agent is allowed', async (label, raw) => {
		const { error, requests } = await executeFailure({
			parameters: documentItem('patch', {
				documentId: 'orders/1',
				allowFromAiAgent: true,
				patchScript: 'this.Y = 2;',
			}),
			node: asTool({ ...raw }),
		});

		expect(error).toMatchObject({
			message: `${label} cannot come from $fromAI`,
			description: expect.stringContaining('Script Parameters'),
		});
		expect(requests).toHaveLength(0);
	});

	it('accepts Script Parameters from $fromAI', async () => {
		const { requests } = await execute({
			parameters: documentItem('patch', {
				documentId: 'orders/1',
				allowFromAiAgent: true,
				patchScript: 'this.Total = args.total;',
				scriptParameters: '{"total": 5}',
			}),
			node: asTool({
				patchScript: 'this.Total = args.total;',
				scriptParameters: "={{ JSON.stringify({ total: $fromAI('total', '', 'number') }) }}",
			}),
			respond: respondToBatch,
		});

		expect(bulkCommands(requests[0].options.body)[0]).toMatchObject({
			Patch: { Script: 'this.Total = args.total;', Values: { total: 5 } },
		});
	});
});
