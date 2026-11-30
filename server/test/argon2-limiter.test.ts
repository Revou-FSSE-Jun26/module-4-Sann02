import { describe, expect, it } from 'vitest';
import { createConcurrencyLimiter } from '../src/services/argon2-limiter.js';

describe('Argon2 concurrency limiter',()=>{
  it('queues a fifth concurrent operation until one of the first four finishes',async()=>{
    const withLimit=createConcurrencyLimiter(4);
    let started=0;
    let completed=0;
    let signalFifthStarted!:()=>void;
    const fifthStarted=new Promise<void>(resolve=>{signalFifthStarted=resolve;});
    const releases:Array<()=>void>=[];
    const operations=Array.from({length:5},()=>withLimit(()=>{
      started++;
      if(started===5) signalFifthStarted();
      return new Promise<void>(resolve=>{
        let done=false;
        releases.push(()=>{
          if(done) return;
          done=true;
          completed++;
          resolve();
        });
      });
    }));

    try {
      await Promise.resolve();
      expect(started).toBe(4);
      releases[0]!();
      await operations[0];
      await fifthStarted;
      expect(started).toBe(5);
    } finally {
      for (let attempt=0;completed<5 && attempt<10;attempt++) {
        releases.forEach(release=>release());
        await new Promise(resolve=>setTimeout(resolve,0));
      }
      await Promise.all(operations);
    }

  });
});
