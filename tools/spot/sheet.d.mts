export const SIZE: number;
export function sheet(of: { lat: number; lon: number; km: number; marks?: number[][]; plain?: boolean; get: (url: string) => Promise<Response | null>; inflate: (b: Uint8Array) => Uint8Array | Promise<Uint8Array> }): Promise<{ svg: string; named: { dist: number; line: string }[]; whole: boolean; up: (lat: number, lon: number) => number }>;
