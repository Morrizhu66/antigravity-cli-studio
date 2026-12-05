export type AcpConnectionState = 'disconnected' | 'connecting' | 'ready' | 'error';

export interface AcpAuthMethod {
  id: string;
  name: string;
  description?: string;
}

export interface AcpInitializeResult {
  protocolVersion: number;
  agentInfo?: {
    name: string;
    version: string;
  };
  agentCapabilities?: Record<string, unknown>;
  authMethods?: AcpAuthMethod[];
}

export interface AcpModelItem {
  modelId: string;
  name: string;
}

export interface AcpModeItem {
  id: string;
  name: string;
  description?: string;
}

export interface AcpConfigOptionValue {
  value: string;
  name: string;
  description?: string;
}

export interface AcpConfigOption {
  id: string;
  name: string;
  category?: string;
  type: string;
  currentValue: string;
  options: AcpConfigOptionValue[];
}

export interface AcpSlashCommand {
  name: string;
  description?: string;
  input?: {
    hint?: string;
  };
}

export interface AcpToolLocation {
  path: string;
  line?: number;
}

export interface AcpToolDiffContent {
  type: 'diff';
  path: string;
  oldText?: string | null;
  newText?: string | null;
}

export interface AcpToolTextContent {
  type: 'content' | 'text' | string;
  content?: {
    type: string;
    text?: string;
  };
  text?: string;
}

export type AcpToolContentItem = AcpToolDiffContent | AcpToolTextContent | Record<string, unknown>;

export interface AcpPlanEntry {
  content: string;
  status: 'pending' | 'in_progress' | 'completed' | string;
  priority?: string;
}

export interface AcpSessionNewResult {
  sessionId: string;
  models?: {
    availableModels: AcpModelItem[];
    currentModelId: string;
  };
  modes?: {
    currentModeId: string;
    availableModes: AcpModeItem[];
  };
  configOptions?: AcpConfigOption[];
  _meta?: {
    antigravity?: {
      tier?: {
        name: string;
        id: string;
        upgradeUri?: string;
      };
    };
  };
}

export interface AcpSessionListItem {
  sessionId: string;
  cwd?: string;
  title?: string;
  updatedAt?: string;
}

export interface AcpPromptUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  cachedWriteTokens?: number;
  thoughtTokens?: number;
  totalTokens?: number;
}

export interface AcpPromptResult {
  stopReason?: string;
  usage?: AcpPromptUsage;
}

export interface AcpPermissionOption {
  optionId: string;
  name: string;
  kind?: string;
}

export interface AcpPermissionRequest {
  requestId: string;
  sessionId: string;
  toolCall: {
    toolCallId: string;
    title?: string;
    kind?: string;
    rawInput?: unknown;
    content?: AcpToolContentItem[];
    locations?: AcpToolLocation[];
  };
  options: AcpPermissionOption[];
}

export interface AcpElicitationChoice {
  const: string;
  title?: string;
  description?: string;
}

export interface AcpElicitationFieldSchema {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'array' | string;
  title?: string;
  description?: string;
  default?: unknown;
  enum?: string[];
  enumNames?: string[];
  oneOf?: AcpElicitationChoice[];
  items?: {
    type?: string;
    enum?: string[];
    anyOf?: AcpElicitationChoice[];
    oneOf?: AcpElicitationChoice[];
  };
  minimum?: number;
  maximum?: number;
}

export interface AcpElicitationRequest {
  requestId: string;
  sessionId: string;
  toolCallId?: string;
  mode: 'form' | 'url' | string;
  message: string;
  url?: string;
  requestedSchema?: {
    type?: string;
    required?: string[];
    properties?: Record<string, AcpElicitationFieldSchema>;
  };
}

export interface AcpElicitationResponse {
  action: 'accept' | 'decline' | 'cancel';
  content?: Record<string, unknown>;
}

export type AcpPromptBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  | {
      type: 'resource';
      resource: {
        uri: string;
        mimeType?: string;
        text: string;
      };
    };

export interface AcpUpdatePayload {
  sessionUpdate: string;
  content?: {
    type?: string;
    text?: string;
  };
  availableCommands?: AcpSlashCommand[];
  used?: number;
  size?: number;
  title?: string;
  currentModeId?: string;
  configOptions?: AcpConfigOption[];
  toolCallId?: string;
  name?: string;
  args?: Record<string, unknown>;
  kind?: string;
  status?: string;
  rawInput?: unknown;
  rawOutput?: unknown;
  locations?: AcpToolLocation[];
  entries?: AcpPlanEntry[];
  [key: string]: unknown;
}

export interface AcpSessionUpdateEvent {
  sessionId: string;
  update: AcpUpdatePayload;
}
