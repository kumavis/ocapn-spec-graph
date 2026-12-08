// req: TCP-CONST-1
export const TCP_TRANSPORT = 'tcp-testing-only';

export type TcpErrorCode =
  | 'BAD_LOCATION' | 'WRONG_TRANSPORT' | 'MISSING_HINT' | 'BAD_HINT'
  | 'LISTEN_FAILED' | 'CONNECT_FAILED' | 'NETLAYER_CLOSED' | 'CONNECTION_CLOSED';

// req: TCP-ERR-1
export class TcpError extends Error {
  override readonly name: 'TcpError' = 'TcpError';
  readonly code: TcpErrorCode;
  constructor(code: TcpErrorCode, message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.code = code;
  }
}
