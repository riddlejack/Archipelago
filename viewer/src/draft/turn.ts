let bell: MessagePort | null = null;
const waiting: (() => void)[] = [];
/** To the end of the queue of all that has come in for this worker: a timer would be held back by four thousandths of a second each time. */
export const turn = (): Promise<void> => new Promise((f) => {
  if (!bell) { const c = new MessageChannel(); c.port1.onmessage = () => waiting.shift()?.(); bell = c.port2; }
  waiting.push(f);
  bell.postMessage(0);
});
