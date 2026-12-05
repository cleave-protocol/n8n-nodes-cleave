import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class CleaveProtocolPartnerApi implements ICredentialType {
	name = 'cleaveProtocolPartnerApi';

	displayName = 'Cleave Protocol Partner API';

	icon: Icon = { light: 'file:../icons/cleave.svg', dark: 'file:../icons/cleave.dark.svg' };

	documentationUrl = 'https://cleave.fi/docs/api';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'e.g. cq_live_...',
			description: 'Partner key issued by Cleave Protocol. Keep it on your server only.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.cleave.fi',
			url: '/partner/v1/meta',
			method: 'GET',
		},
	};
}
