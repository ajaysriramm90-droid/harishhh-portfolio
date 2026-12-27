/**
 * Lets the browser draw between slices of heavy setup work, so the loader never freezes.
 * Usage: `const rest = breather(); for (…) { work(); await rest(); }`
 */
const channel = typeof MessageChannel === 'undefined' ? null : new MessageChannel();
const queue: (() => void)[] = [];
if (channel) channel.port1.onmessage = () => queue.shift()?.();

const yieldNow = () =>
  new Promise<void>((done) => {
    if (!channel) return void setTimeout(done);
    queue.push(done);
    channel.port2.postMessage(0);
  });

export function breather(budget = 9) {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < budget) return;
    await yieldNow();
    last = performance.now();
  };
}
