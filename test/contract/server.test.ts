import { describe, expect, it } from 'vitest';

import { database, server, type RavenDbError } from './client';

const missingCertificateMessage =
	'requires client certificate for authentication, but none was provided';

describe('GET /build/version', () => {
	it('returns build information to a trusted client', async () => {
		const response = await server<{ ProductVersion: string; FullVersion: string }>(
			'GET',
			'/build/version',
		);

		expect(response.status).toBe(200);
		expect(response.body.ProductVersion).toMatch(/^\d+\.\d+$/);
		expect(response.body.FullVersion).toMatch(/^\d+\.\d+\.\d+/);
	});

	it('refuses a client that sends no certificate, so it cannot serve as a reachability-only credential test', async () => {
		const response = await server<RavenDbError>('GET', '/build/version', { identity: 'none' });

		expect(response.status).toBe(403);
		expect(response.body.Message).toContain(missingCertificateMessage);
	});
});

describe('GET /databases?namesOnly=true', () => {
	it('lists the databases the certificate can access', async () => {
		const response = await server<{ Databases: string[] }>('GET', '/databases', {
			qs: { namesOnly: true },
		});

		expect(response.status).toBe(200);
		expect(response.body.Databases).toContain(database);
	});

	it('identifies a missing client certificate in the 403 body', async () => {
		const response = await server<RavenDbError>('GET', '/databases', {
			qs: { namesOnly: true },
			identity: 'none',
		});

		expect(response.status).toBe(403);
		expect(response.body.Type).toBe('InvalidAuth');
		expect(response.body.Message).toContain(missingCertificateMessage);
	});

	it('refuses a certificate the server does not know', async () => {
		const response = await server<RavenDbError>('GET', '/databases', {
			qs: { namesOnly: true },
			identity: 'untrusted',
		});

		expect(response.status).toBe(403);
		expect(response.body.Type).toBe('InvalidAuth');
		expect(response.body.Message).toContain('is unknown to the server');
	});
});

describe('GET /certificates/whoami', () => {
	it('describes the trusted client certificate', async () => {
		const response = await server<{ Thumbprint: string; SecurityClearance: string }>(
			'GET',
			'/certificates/whoami',
		);

		expect(response.status).toBe(200);
		expect(response.body.Thumbprint).toMatch(/^[0-9A-F]{40}$/);
		expect(response.body.SecurityClearance).toBe('ClusterAdmin');
	});

	it.each(['none', 'untrusted'] as const)(
		'answers 204 to a %s certificate, so it cannot detect a wrong certificate',
		async (identity) => {
			const response = await server('GET', '/certificates/whoami', { identity });

			expect(response.status).toBe(204);
			expect(response.text).toBe('');
		},
	);
});

describe('a database that does not exist', () => {
	it('answers 500 DatabaseDoesNotExistException rather than 503, so it does not trigger failover', async () => {
		const response = await server<RavenDbError>('GET', '/databases/n8n-missing-database/docs', {
			qs: { id: 'orders/1' },
		});

		expect(response.status).toBe(500);
		expect(response.body).toMatchObject({
			Type: 'Raven.Client.Exceptions.Database.DatabaseDoesNotExistException',
			Message: "Database 'n8n-missing-database' does not exist.",
		});
	});
});
