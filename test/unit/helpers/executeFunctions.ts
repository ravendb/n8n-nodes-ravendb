import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IN8nHttpFullResponse,
	INode,
} from 'n8n-workflow';

export interface ExecuteFunctionsOptions {
	parameters: IDataObject | IDataObject[];
	credentials?: IDataObject;
	continueOnFail?: boolean;
	node?: Partial<INode>;
	respond?: (request: IHttpRequestOptions) => unknown;
}

export interface RecordedRequest {
	credentialsType: string;
	options: IHttpRequestOptions;
}

export const testNode: INode = {
	id: 'ravendb-node',
	name: 'RavenDB',
	type: 'n8n-nodes-ravendb.ravenDb',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

const isHttpResponse = Symbol('httpResponse');

type MarkedResponse = IN8nHttpFullResponse & { [isHttpResponse]: true };

export function httpResponse(statusCode: number, body?: unknown): MarkedResponse {
	return {
		[isHttpResponse]: true,
		statusCode,
		body: body as IN8nHttpFullResponse['body'],
		headers: {},
	};
}

export function networkError(code: string) {
	return Object.assign(new Error(`connect ${code}`), { code });
}

function toFullResponse(result: unknown): IN8nHttpFullResponse {
	if (result !== null && typeof result === 'object' && isHttpResponse in result) {
		const { statusCode, body, headers } = result as MarkedResponse;
		return { statusCode, body, headers };
	}
	return { statusCode: 200, body: result as IN8nHttpFullResponse['body'], headers: {} };
}

export function resourceLocator(value: string, mode = 'list') {
	return { __rl: true, mode, value };
}

function readParameter(
	parameters: IDataObject | undefined,
	name: string,
	options?: { extractValue?: boolean },
): unknown {
	let value: unknown = parameters;
	for (const part of name.split('.')) {
		value = (value as IDataObject | undefined)?.[part];
	}
	if (options?.extractValue && value !== null && typeof value === 'object' && '__rl' in value) {
		return (value as IDataObject).value;
	}
	return value;
}

function sharedContext(
	options: Omit<ExecuteFunctionsOptions, 'parameters'>,
	requests: RecordedRequest[],
) {
	const respond = options.respond ?? (() => undefined);
	return {
		getNode: () => ({ ...testNode, ...options.node }),
		getCredentials: async () => ({
			serverUrl: 'http://localhost:8080',
			useMtls: false,
			...options.credentials,
		}),
		helpers: {
			httpRequestWithAuthentication: async (
				credentialsType: string,
				request: IHttpRequestOptions,
			) => {
				requests.push({ credentialsType, options: request });
				return toFullResponse(await respond(request));
			},
		},
	};
}

export function createExecuteFunctions(options: ExecuteFunctionsOptions) {
	const items = Array.isArray(options.parameters) ? options.parameters : [options.parameters];
	const requests: RecordedRequest[] = [];

	const context = {
		...sharedContext(options, requests),
		getInputData: () => items.map(() => ({ json: {} })),
		getNodeParameter: (
			name: string,
			itemIndex: number,
			fallback?: unknown,
			parameterOptions?: { extractValue?: boolean },
		) => {
			const value = readParameter(items[itemIndex], name, parameterOptions);
			if (value !== undefined) return value;
			if (fallback !== undefined) return fallback;
			throw new Error(`Parameter "${name}" is not set for item ${itemIndex}`);
		},
		continueOnFail: () => options.continueOnFail ?? false,
	};

	return { context: context as unknown as IExecuteFunctions, requests };
}

export function createLoadOptionsFunctions(options: ExecuteFunctionsOptions) {
	const parameters = Array.isArray(options.parameters) ? options.parameters[0] : options.parameters;
	const requests: RecordedRequest[] = [];

	const context = {
		...sharedContext(options, requests),
		getCurrentNodeParameter: (name: string, parameterOptions?: { extractValue?: boolean }) =>
			readParameter(parameters, name, parameterOptions),
	};

	return { context: context as unknown as ILoadOptionsFunctions, requests };
}
