export function start(o?: { port?: number; root?: string }): Promise<{ port: number; links: string[]; close(): Promise<void> }>;
export function hostScript(port: number): string;
