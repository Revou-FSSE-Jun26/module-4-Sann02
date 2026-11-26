import { describe, expect, it } from 'vitest';
import { createConcurrencyLimiter } from '../src/services/argon2-limiter.js';

describe('Argon2 concurrency limiter',()=>{
  it('queues a fifth concurrent operation until one of the first four finishes',async()=>{
    const withLimit=createConcurrencyLimiter(4);
    let started=0;
    const releases:Array<()=>void>=[];
    const operations=Array.from({length:5},()=>withLimit(()=>{
      started++;
      return new Promise<void>(resolve=>releases.push(resolve));
    }));

    await Promise.resolve();
    expect(started).toBe(4);
    releases[0]!();
    await Promise.resolve();
    expect(started).toBe(5);

    releases.forEach(release=>release());
    await Promise.all(operations);
  });
});
