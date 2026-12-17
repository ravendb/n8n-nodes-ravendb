import { beforeAll, describe, expect, inject, it } from 'vitest';

import { pemCredential } from './credentials';
import { executeWorkflow, importCredential, nodeError } from './n8n';
import { n8nSendsClientCertificate } from './version';
import { credentialFixture, ravenDbWorkflow } from './workflows';

const credential = credentialFixture('RavenDB e2e old n8n', pemCredential);

describe.skipIf(n8nSendsClientCertificate)('RavenDB node in n8n older than 2.19', () => {
	beforeAll(async () => await importCredential(credential));

	it('tells the user to upgrade n8n, because the certificates are not sent', async () => {
		const run = await executeWorkflow(
			ravenDbWorkflow('Old n8n', credential, [
				{
					name: 'Get',
					parameters: {
						resource: 'document',
						operation: 'get',
						database: { __rl: true, mode: 'name', value: inject('database') },
						documentId: 'people/1',
					},
				},
			]),
		);

		expect(run.status).toBe('error');
		expect(nodeError(run, 'Get')).toMatchObject({
			message: 'The RavenDB server certificate could not be verified',
			description: expect.stringContaining('Upgrade n8n to 2.19 or later'),
		});
	});
});
