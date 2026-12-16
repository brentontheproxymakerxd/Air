declare module '@mercuryworkshop/wisp-js/server' {
  import type { IncomingMessage } from 'node:http';
  import type { Duplex } from 'node:stream';

  export const server: {
    routeRequest: (
      request: IncomingMessage,
      socket: Duplex,
      head: Buffer,
      connOptions?: Record<string, unknown>
    ) => void;
    options: {
      allow_direct_ip: boolean;
      allow_private_ips: boolean;
      allow_loopback_ips: boolean;
      wisp_version: number;
      [key: string]: unknown;
    };
  };
}
