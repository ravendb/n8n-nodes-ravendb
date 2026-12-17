import type {
	IDataObject,
	INodeCredentialTestResult,
	INodeListSearchResult,
	INodeTypeDescription,
} from 'n8n-workflow';
import { fetch } from 'undici';

import { n8nUrl } from '../support/environment';
import { resetUserManagement } from './n8n';

function generatedOwner() {
	const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
	return {
		email: `e2e-${suffix}@n8n-nodes-ravendb.test`,
		firstName: 'E2E',
		lastName: 'Owner',
		password: `E2e-${suffix}-Aa1`,
	};
}

const baseHeaders = {
	'Content-Type': 'application/json',
	'browser-id': 'n8n-nodes-ravendb-e2e',
};

async function post(path: string, body: unknown, cookie?: string) {
	return await fetch(`${n8nUrl}${path}`, {
		method: 'POST',
		headers: cookie ? { ...baseHeaders, cookie } : baseHeaders,
		body: JSON.stringify(body),
	});
}

async function data<T>(response: Awaited<ReturnType<typeof fetch>>, action: string): Promise<T> {
	const text = await response.text();
	if (!response.ok) throw new Error(`${action} failed with ${response.status}: ${text}`);
	return (JSON.parse(text) as { data: T }).data;
}

export async function signIn() {
	await resetUserManagement();
	const response = await post('/rest/owner/setup', generatedOwner());
	await data(response, 'Setting up the n8n owner');
	const cookie = response.headers
		.getSetCookie()
		.map((value) => value.split(';')[0])
		.join('; ');

	async function createCredential(credentialData: IDataObject) {
		const credential = { name: 'RavenDB e2e', type: 'ravenDbApi', data: credentialData };
		const created = await data<{ id: string }>(
			await post('/rest/credentials', credential, cookie),
			'Creating the credential',
		);
		return { ...credential, id: created.id };
	}

	return {
		async nodeTypes(): Promise<INodeTypeDescription[]> {
			const response = await fetch(`${n8nUrl}/types/nodes.json`, {
				headers: { ...baseHeaders, cookie },
			});
			if (!response.ok) throw new Error(`Reading node types failed with ${response.status}`);
			return (await response.json()) as INodeTypeDescription[];
		},

		async testCredential(credentialData: IDataObject): Promise<INodeCredentialTestResult> {
			return await data<INodeCredentialTestResult>(
				await post(
					'/rest/credentials/test',
					{ credentials: await createCredential(credentialData) },
					cookie,
				),
				'Testing the credential',
			);
		},

		async searchList(
			credentialData: IDataObject,
			parameter: string,
			methodName: string,
			currentNodeParameters: IDataObject,
		): Promise<INodeListSearchResult> {
			const credential = await createCredential(credentialData);
			return await data<INodeListSearchResult>(
				await post(
					'/rest/dynamic-node-parameters/resource-locator-results',
					{
						path: `parameters.${parameter}`,
						nodeTypeAndVersion: { name: 'n8n-nodes-ravendb.ravenDb', version: 1 },
						methodName,
						currentNodeParameters,
						credentials: { ravenDbApi: { id: credential.id, name: credential.name } },
					},
					cookie,
				),
				`Searching ${parameter}`,
			);
		},
	};
}
