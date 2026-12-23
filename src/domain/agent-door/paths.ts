const settingsPaths=['/api/rer/business-settings','/rer-business-logo','/rer-business.css'];
const doorPaths=['/api/rer/agent-grants','/api/rer/native-approval-read','/api/rer/agent-decisions','/api/rer/agent-access/revoke','/api/rer/standing-approvals-read','/mcp','/api/rer/agent-policy','/agents','/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp'];

export const hasInstallerBearer=(request:Request)=>/^Bearer[ \t]+rerg_/i.test(request.headers.get('authorization')??'');

export function agentDoorRoute(path: string) {
 if(settingsPaths.includes(path))return 'settings';
 if(doorPaths.includes(path)||path.startsWith('/agents/'))return 'door';
 return null;
}
