import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { rebalanceRankKeys, rankBetween } from '../src/domain/rank.js';

const asciiCCompare=(a:string,b:string)=>a<b?-1:a>b?1:0;

describe('rank keys',()=>{
  it('creates unique keys that sort in the expected order under C collation',()=>{
    fc.assert(fc.property(fc.uniqueArray(fc.uuid(),{maxLength:100}),ids=>{
      const keys=rebalanceRankKeys(ids);
      expect(new Set(keys.values()).size).toBe(ids.length);
      const actual=[...keys.entries()].sort((a,b)=>asciiCCompare(a[1],b[1])).map(([id])=>id);
      expect(actual).toEqual(ids);
    }));
  });

  it('rebalance preserves the caller-supplied visible order',()=>{
    fc.assert(fc.property(fc.uniqueArray(fc.uuid(),{maxLength:100}),ids=>{
      const keys=rebalanceRankKeys(ids);
      expect([...keys.entries()].sort((a,b)=>asciiCCompare(a[1],b[1])).map(([id])=>id)).toEqual(ids);
    }));
  });

  it('returns a key strictly between its neighbors when space remains',()=>{
    const all=rebalanceRankKeys(['left','right']);
    const middle=rankBetween(all.get('left')!,all.get('right')!);
    expect(middle).not.toBeNull();
    expect(all.get('left')! < middle!).toBe(true);
    expect(middle! < all.get('right')!).toBe(true);
  });
});
