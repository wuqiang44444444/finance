/** 把若干整数混合成 32 位种子。相同输入永远得到相同输出，行情的可复现性都建立在它上面。 */
export function hash(a: number, b = 0, c = 0, d = 0): number {
  let h = 0x9e3779b9 ^ a;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) ^ b;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) ^ c;
  h = Math.imul(h ^ (h >>> 16), 0x27d4eb2f) ^ d;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export const hash01 = (a: number, b = 0, c = 0, d = 0) => hash(a, b, c, d) / 4294967296;

/** mulberry32 */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed | 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** 近似标准正态（三个均匀分布之和），比 Box-Muller 快，尾部更短。 */
  norm(): number {
    return (this.next() + this.next() + this.next() - 1.5) * 2;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
}
