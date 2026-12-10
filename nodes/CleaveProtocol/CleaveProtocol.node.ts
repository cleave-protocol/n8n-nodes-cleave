import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const BASE_URL = 'https://api.cleave.fi';
const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';

const chainOptions = [
	{ name: 'Arbitrum', value: 42161 },
	{ name: 'Base', value: 8453 },
	{ name: 'BNB Chain', value: 56 },
	{ name: 'Ethereum', value: 1 },
	{ name: 'Optimism', value: 10 },
	{ name: 'Polygon', value: 137 },
];

const quoteOperations = ['getQuote', 'getCrossChainQuote'];

function chainField(
	displayName: string,
	name: string,
	operations: string[],
	description: string,
	defaultChain = 8453,
): INodeProperties {
	return {
		displayName,
		name,
		type: 'options',
		options: chainOptions,
		default: defaultChain,
		required: true,
		description,
		displayOptions: { show: { operation: operations } },
	};
}

const properties: INodeProperties[] = [
	{
		displayName: 'Authentication',
		name: 'authentication',
		type: 'options',
		options: [
			{ name: 'None', value: 'none' },
			{ name: 'Partner API Key', value: 'partnerApiKey' },
		],
		default: 'none',
		description:
			'The public API needs no key. With a partner key, requests go to the partner API and count against the key’s own limit.',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		options: [
			{
				name: 'Get Cross-Chain Quote',
				value: 'getCrossChainQuote',
				action: 'Get quote for swap between chains',
				description: 'Quote a transfer or swap from one chain to another',
			},
			{
				name: 'Get Cross-Chain Status',
				value: 'getCrossChainStatus',
				action: 'Get status of transfer between chains',
				description: 'Check whether a sent cross-chain transfer has arrived',
			},
			{
				name: 'Get Prices',
				value: 'getPrices',
				action: 'Get token prices',
				description: 'Retrieve USD prices of up to 4 tokens on one chain',
			},
			{
				name: 'Get Quote',
				value: 'getQuote',
				action: 'Get swap quote',
				description: 'Quote a token swap on one chain',
			},
			{
				name: 'Get Supported Chains',
				value: 'getSupportedChains',
				action: 'Get supported chains',
				description: 'Retrieve the chains where quotes are served',
			},
			{
				name: 'Search Tokens',
				value: 'searchTokens',
				action: 'Search tokens',
				description: 'Find tokens on a chain by symbol, name or address',
			},
		],
		default: 'getQuote',
	},
	chainField('Chain', 'chainId', ['getQuote', 'searchTokens', 'getPrices'], 'Chain to use'),
	chainField(
		'Source Chain',
		'chainId',
		['getCrossChainQuote', 'getCrossChainStatus'],
		'Chain where the token is sent from',
	),
	chainField(
		'Destination Chain',
		'toChainId',
		['getCrossChainQuote'],
		'Chain where the token arrives',
		42161,
	),
	{
		displayName: 'Token to Sell',
		name: 'sellAddress',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
		description: `Contract address of the token to sell on the source chain. For the native coin (ETH, BNB or POL), use ${NATIVE}.`,
		displayOptions: { show: { operation: quoteOperations } },
	},
	{
		displayName: 'Token to Buy',
		name: 'buyAddress',
		type: 'string',
		default: '',
		required: true,
		placeholder: `e.g. ${NATIVE}`,
		description: `Contract address of the token to receive. For the native coin (ETH, BNB or POL), use ${NATIVE}.`,
		displayOptions: { show: { operation: quoteOperations } },
	},
	{
		displayName: 'Amount (Base Units)',
		name: 'amountIn',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 100000000',
		description:
			'Exact amount to sell, in the token’s smallest unit. For example, 100000000 is 100 USDC on Base, which has 6 decimals.',
		displayOptions: { show: { operation: quoteOperations } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { operation: ['getQuote'] } },
		options: [
			{
				displayName: 'Deadline',
				name: 'deadline',
				type: 'number',
				default: 0,
				description: 'Unix time in seconds after which the swap is no longer valid',
			},
			{
				displayName: 'Recipient',
				name: 'recipient',
				type: 'string',
				default: '',
				placeholder: 'e.g. 0x...',
				description:
					'Wallet that receives the tokens. With a recipient, slippage and a deadline, the quote includes a ready transaction for the user’s wallet to sign.',
			},
			{
				displayName: 'Slippage (Basis Points)',
				name: 'slippageBps',
				type: 'number',
				typeOptions: { minValue: 0, maxValue: 9999 },
				default: 50,
				description: 'Sets the quoted minimum. 50 is 0.5%.',
			},
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'crossChainFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { operation: ['getCrossChainQuote'] } },
		options: [
			{
				displayName: 'Deadline',
				name: 'deadline',
				type: 'number',
				default: 0,
				description:
					'Unix time in seconds after which a swap on the source chain is no longer valid',
			},
			{
				displayName: 'Recipient',
				name: 'recipient',
				type: 'string',
				default: '',
				placeholder: 'e.g. 0x...',
				description: 'Wallet that receives the tokens on the destination chain',
			},
			{
				displayName: 'Sender',
				name: 'sender',
				type: 'string',
				default: '',
				placeholder: 'e.g. 0x...',
				description:
					'Wallet that signs on the source chain. A ready transaction needs a sender and a recipient. A route that swaps on the source chain also needs Slippage and Deadline, and a token-to-token quote needs Slippage of at least 1.',
			},
			{
				displayName: 'Slippage (Basis Points)',
				name: 'slippageBps',
				type: 'number',
				typeOptions: { minValue: 0, maxValue: 9999 },
				default: 50,
				description:
					'Sets the quoted minimum. 50 is 0.5%. A token-to-token quote needs at least 1.',
			},
		],
	},
	{
		displayName: 'Transaction Hash',
		name: 'txHash',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. 0x5c50...',
		description: 'Hash of the transaction that sent the transfer on the source chain',
		displayOptions: { show: { operation: ['getCrossChainStatus'] } },
	},
	{
		displayName: 'Search Term',
		name: 'query',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. usdc',
		description: 'Symbol, name or full contract address, 1 to 48 characters',
		displayOptions: { show: { operation: ['searchTokens'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 50 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { operation: ['searchTokens'] } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { operation: ['searchTokens'], authentication: ['none'] } },
		options: [
			{
				displayName: 'Include Unlisted Tokens',
				name: 'unlisted',
				type: 'boolean',
				default: false,
				description:
					'Whether to also return tokens that are not on Cleave’s token list. They are unverified: check each one before use.',
			},
		],
	},
	{
		displayName: 'Token Addresses',
		name: 'addresses',
		type: 'string',
		default: '',
		required: true,
		placeholder: `e.g. 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913,${NATIVE}`,
		description: 'One to four token addresses, separated by commas',
		displayOptions: { show: { operation: ['getPrices'] } },
	},
	{
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: true,
		description: 'Whether to return a simplified version of the response instead of the raw data',
		displayOptions: {
			show: {
				operation: ['getQuote', 'getCrossChainQuote', 'getCrossChainStatus', 'getSupportedChains'],
			},
		},
	},
];

type Rail = IDataObject & {
	eta?: IDataObject | null;
	execution?: IDataObject | null;
	claim?: IDataObject | null;
	notices?: IDataObject[];
};

function setIfPresent(qs: IDataObject, key: string, value: unknown) {
	if (value === undefined || value === null || value === '') return;
	if (typeof value === 'number' && key === 'deadline' && value <= 0) return;
	qs[key] = value;
}

function approvalsOf(execution: IDataObject | null | undefined): IDataObject[] {
	if (!execution) return [];
	const list =
		(execution.approvals as IDataObject[] | undefined) ??
		(execution.approval ? [execution.approval as IDataObject] : []);
	return list.map((approval) => {
		const entry: IDataObject = {
			token: approval.token,
			spender: approval.spender,
			amount: approval.amount,
		};
		if (approval.tx) entry.tx = approval.tx;
		return entry;
	});
}

function simplifyQuote(body: IDataObject): IDataObject {
	const measured = body.preferredExecution === 'measured';
	const execution = (measured ? body.executionMeasured : body.execution) as IDataObject | null;
	return {
		status: body.status,
		chainId: body.chainId,
		approvals: approvalsOf(execution),
		amountOut: body.amountOutNet,
		amountOutUsd: body.amountOutUsd,
		minOut: body.minOut,
		quotedAt: body.quotedAt,
		ttlSec: body.ttlSec,
		notices: body.notices,
		tx: (measured ? body.txMeasured : body.tx) ?? null,
	};
}

function simplifyCrossChainQuote(body: IDataObject): IDataObject {
	const rails = (body.rails as Rail[] | undefined) ?? [];
	const direct = rails.find((rail) => !rail.claim);
	const rail: Rail = direct ?? rails[0] ?? {};
	const notices = [
		...((body.notices as IDataObject[] | undefined) ?? []),
		...(rail.notices ?? []),
	];
	if (!direct && rails.length > 0) {
		notices.push({
			code: 'claim_routes_only',
			level: 'info',
			message:
				'Every route on this lane also needs a claim transaction on the destination chain. Turn off Simplify to get the routes and their claim details.',
		});
	}
	return {
		status: body.status,
		chainId: body.chainId,
		toChainId: body.toChainId,
		approvals: direct ? approvalsOf(direct.execution) : [],
		amountOut: rail.amountOut ?? null,
		amountOutDecimals: rail.amountOutDecimals ?? null,
		amountOutUsd: rail.amountOutUsd ?? null,
		amountOutKind: rail.amountOutKind ?? null,
		minimum: rail.minimum ?? null,
		expiresAt: rail.expiresAt ?? null,
		notices,
		tx: direct ? (direct.tx ?? null) : null,
	};
}

function simplifyStatus(body: IDataObject): IDataObject {
	return {
		status: body.status,
		detail: body.detail,
		chainId: body.chainId,
		txHash: body.txHash,
		toChainId: body.toChainId,
		destinationTx: body.destinationTx,
		deliveredToken: body.deliveredToken,
		refund: body.refund,
		claim: body.claim,
		checkedAt: body.checkedAt,
	};
}

function simplifyChain(chain: IDataObject): IDataObject {
	return {
		chainId: chain.chainId,
		name: chain.name,
		quotesEnabled: chain.quotesEnabled,
		nativeSentinel: chain.nativeSentinel,
		wrappedNative: chain.wrappedNative,
		usdc: chain.usdc,
		usdcDecimals: chain.usdcDecimals,
	};
}

export class CleaveProtocol implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Cleave Protocol',
		name: 'cleaveProtocol',
		icon: { light: 'file:../../icons/cleave.svg', dark: 'file:../../icons/cleave.dark.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Quote swaps that can be split across several DEX pools, and cross-chain swaps, with Cleave Protocol',
		defaults: {
			name: 'Cleave Protocol',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'cleaveProtocolPartnerApi',
				required: true,
				displayOptions: { show: { authentication: ['partnerApiKey'] } },
			},
		],
		properties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const request = async (
			itemIndex: number,
			path: string,
			qs: IDataObject,
			publicOnly = false,
		): Promise<IDataObject> => {
			const authentication = this.getNodeParameter('authentication', itemIndex) as string;
			const partner = authentication === 'partnerApiKey' && !publicOnly;
			const options: IHttpRequestOptions = {
				method: 'GET',
				baseURL: BASE_URL,
				url: `${partner ? '/partner/v1' : '/v1'}${path}`,
				qs,
				headers: { Accept: 'application/json' },
				json: true,
				returnFullResponse: true,
				ignoreHttpStatusErrors: true,
			};
			const response = partner
				? await this.helpers.httpRequestWithAuthentication.call(
						this,
						'cleaveProtocolPartnerApi',
						options,
					)
				: await this.helpers.httpRequest(options);
			const statusCode = response.statusCode as number;
			const body = (response.body ?? {}) as IDataObject;
			if (statusCode >= 400) {
				const error = (body.error ?? {}) as IDataObject;
				const code = [error.code, error.reason].filter(Boolean).join(' / ');
				throw new NodeApiError(this.getNode(), body as JsonObject, {
					itemIndex,
					httpCode: String(statusCode),
					message: (error.message as string) || `Request failed with status ${statusCode}`,
					description: [code, error.detail].filter(Boolean).join(': ') || undefined,
				});
			}
			return body;
		};

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const operation = this.getNodeParameter('operation', itemIndex) as string;
				let output: IDataObject[] = [];

				if (operation === 'getQuote' || operation === 'getCrossChainQuote') {
					const cross = operation === 'getCrossChainQuote';
					const qs: IDataObject = {
						chainId: this.getNodeParameter('chainId', itemIndex) as number,
						tokenIn: (this.getNodeParameter('sellAddress', itemIndex) as string).trim(),
						tokenOut: (this.getNodeParameter('buyAddress', itemIndex) as string).trim(),
						amountIn: String(this.getNodeParameter('amountIn', itemIndex)).trim(),
					};
					if (cross) {
						qs.toChainId = this.getNodeParameter('toChainId', itemIndex) as number;
						if (qs.toChainId === qs.chainId) {
							throw new NodeOperationError(
								this.getNode(),
								'The destination chain must differ from the source chain. Use Get Quote for a swap on one chain.',
								{ itemIndex },
							);
						}
					}
					const fields = this.getNodeParameter(
						cross ? 'crossChainFields' : 'additionalFields',
						itemIndex,
						{},
					) as IDataObject;
					for (const key of ['slippageBps', 'recipient', 'sender', 'deadline']) {
						setIfPresent(
							qs,
							key,
							typeof fields[key] === 'string' ? (fields[key] as string).trim() : fields[key],
						);
					}
					const body = await request(itemIndex, '/quote', qs);
					const simplify = this.getNodeParameter('simplify', itemIndex, true) as boolean;
					output = [
						simplify ? (cross ? simplifyCrossChainQuote(body) : simplifyQuote(body)) : body,
					];
				} else if (operation === 'getCrossChainStatus') {
					const chainId = this.getNodeParameter('chainId', itemIndex) as number;
					const txHash = (this.getNodeParameter('txHash', itemIndex) as string).trim();
					if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
						throw new NodeOperationError(
							this.getNode(),
							'The transaction hash must be 0x followed by 64 hex characters',
							{ itemIndex },
						);
					}
					const body = await request(itemIndex, `/bridge/status/${chainId}/${txHash}`, {}, true);
					const simplify = this.getNodeParameter('simplify', itemIndex, true) as boolean;
					output = [simplify ? simplifyStatus(body) : body];
				} else if (operation === 'searchTokens') {
					const qs: IDataObject = {
						chainId: this.getNodeParameter('chainId', itemIndex) as number,
						q: (this.getNodeParameter('query', itemIndex) as string).trim(),
						limit: this.getNodeParameter('limit', itemIndex, 50) as number,
					};
					const authentication = this.getNodeParameter('authentication', itemIndex) as string;
					const searchOptions = this.getNodeParameter('options', itemIndex, {}) as IDataObject;
					const unlisted =
						authentication === 'none' && ((searchOptions.unlisted as boolean | undefined) ?? false);
					if (unlisted) qs.unlisted = 1;
					const body = await request(itemIndex, '/tokens/search', qs);
					const listed = ((body.tokens as IDataObject[] | undefined) ?? []).map((token) => ({
						...token,
						chainId: qs.chainId,
						listed: true,
					}));
					const extra = unlisted
						? (
								((body.unlisted as IDataObject | null)?.tokens as IDataObject[] | undefined) ?? []
							).map((token) => ({ ...token, chainId: qs.chainId, listed: false }))
						: [];
					output = [...listed, ...extra];
				} else if (operation === 'getPrices') {
					const chainId = this.getNodeParameter('chainId', itemIndex) as number;
					const tokens = (this.getNodeParameter('addresses', itemIndex) as string)
						.split(',')
						.map((t) => t.trim())
						.filter(Boolean);
					if (tokens.length < 1 || tokens.length > 4) {
						throw new NodeOperationError(this.getNode(), 'Enter one to four token addresses', {
							itemIndex,
						});
					}
					const body = await request(itemIndex, '/prices', { chainId, tokens: tokens.join(',') });
					const prices = (body.prices ?? {}) as IDataObject;
					output = Object.keys(prices).map((token) => {
						const price = prices[token] as IDataObject | null;
						return { chainId, token, usd: price?.usd ?? null, at: price?.at ?? null };
					});
				} else if (operation === 'getSupportedChains') {
					const body = await request(itemIndex, '/meta', {});
					const chains = (body.chains as IDataObject[] | undefined) ?? [];
					const simplify = this.getNodeParameter('simplify', itemIndex, true) as boolean;
					output = simplify ? chains.map(simplifyChain) : chains;
				} else {
					throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, {
						itemIndex,
					});
				}

				for (const json of output) {
					returnData.push({ json, pairedItem: { item: itemIndex } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex });
			}
		}

		return [returnData];
	}
}
