import type { IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

const operationsNeedingConsent: Record<string, string> = {
	delete: 'Deleting documents',
	patch: 'Running patch scripts',
};

export const allowFromAiAgentField: INodeProperties = {
	displayName: 'Allow From AI Agent',
	name: 'allowFromAiAgent',
	type: 'boolean',
	default: false,
	description:
		'Whether the AI Agent may run this operation. Off by default, because the agent decides which documents it changes. Consider human review for these tool calls.',
	displayOptions: {
		show: {
			'@tool': [true],
			resource: ['document'],
			operation: Object.keys(operationsNeedingConsent),
		},
	},
};

export function isRunningAsAiTool(this: IExecuteFunctions) {
	return this.getNode().type.endsWith('Tool');
}

export function assertAllowedForAiAgent(
	this: IExecuteFunctions,
	resource: string,
	operation: string,
) {
	const action = resource === 'document' ? operationsNeedingConsent[operation] : undefined;
	if (action === undefined || !isRunningAsAiTool.call(this)) return;
	if (this.getNodeParameter('allowFromAiAgent', 0, false) === true) return;

	throw new NodeOperationError(this.getNode(), `${action} is turned off for AI Agents`, {
		description:
			'Turn on "Allow From AI Agent" on this RavenDB tool to let the agent use it. Consider adding human review for its tool calls.',
	});
}

const fromAi = /\$fromai\s*\(/i;

export function assertNotFromAi(
	this: IExecuteFunctions,
	path: string,
	label: string,
	itemIndex: number,
) {
	let value: unknown = this.getNode().parameters;
	for (const part of path.split('.')) {
		value = (value as Record<string, unknown> | undefined)?.[part];
	}
	if (typeof value === 'string' && fromAi.test(value)) {
		throw new NodeOperationError(this.getNode(), `${label} cannot come from $fromAI`, {
			itemIndex,
			description:
				'Write the script yourself, and let the model fill Script Parameters with $fromAI instead.',
		});
	}
}
