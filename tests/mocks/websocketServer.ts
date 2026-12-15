/**
 * Mock WebSocket Server for testing
 * Provides a simple WebSocket server that can simulate platform-specific behavior
 */

import { WebSocketServer, WebSocket } from 'ws';
import { EventEmitter } from 'events';
import type { AddressInfo } from 'net';

export interface MockWebSocketMessage {
  type: string;
  [key: string]: unknown;
}

export class MockWebSocketServer extends EventEmitter {
  private server: WebSocketServer | null = null;
  private clients: Set<WebSocket> = new Set();
  private port: number;
  private url: string | null = null;
  private messageHandler?: (ws: WebSocket, message: string) => void;

  constructor(port: number = 0) {
    super();
    this.port = port;
  }

  /**
   * Start the mock WebSocket server
   */
  start(): Promise<string> {
    return new Promise((resolve, reject) => {
      try {
        this.server = new WebSocketServer({ port: this.port });

        this.server.on('listening', () => {
          const address = this.server?.address() as AddressInfo;
          this.port = address.port;
          this.url = `ws://localhost:${this.port}`;
          this.emit('listening', this.url);
          resolve(this.url);
        });

        this.server.on('connection', (ws: WebSocket, req) => {
          this.clients.add(ws);
          this.emit('connection', ws, req);

          ws.on('message', (data: Buffer) => {
            const message = data.toString();
            this.emit('message', ws, message);

            if (this.messageHandler) {
              this.messageHandler(ws, message);
            }
          });

          ws.on('close', () => {
            this.clients.delete(ws);
            this.emit('disconnect', ws);
          });

          ws.on('error', (error) => {
            this.emit('error', ws, error);
          });
        });

        this.server.on('error', (error) => {
          this.emit('server-error', error);
          reject(error);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Stop the mock WebSocket server
   */
  async stop(): Promise<void> {
    return new Promise((resolve) => {
      // Close all client connections
      for (const client of this.clients) {
        client.close();
      }
      this.clients.clear();

      // Close the server
      if (this.server) {
        this.server.close(() => {
          this.server = null;
          this.url = null;
          this.emit('closed');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * Get the server URL
   */
  getUrl(): string | null {
    return this.url;
  }

  /**
   * Send a message to all connected clients
   */
  broadcast(message: string | object): void {
    const data = typeof message === 'string' ? message : JSON.stringify(message);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  }

  /**
   * Send a message to a specific client
   */
  sendToClient(client: WebSocket, message: string | object): void {
    const data = typeof message === 'string' ? message : JSON.stringify(message);
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }

  /**
   * Set a custom message handler
   */
  setMessageHandler(handler: (ws: WebSocket, message: string) => void): void {
    this.messageHandler = handler;
  }

  /**
   * Get connected clients count
   */
  getClientCount(): number {
    return this.clients.size;
  }
}
