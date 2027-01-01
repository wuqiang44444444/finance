export interface Stock {
  id: number;
  code: string;
  name: string;
  /** 拼音首字母，用于搜索 */
  py: string;
  sector: string;
  /** 模拟价格长期围绕波动的中枢（元），不代表真实股价 */
  anchor: number;
  /** 流通股本（亿股），量级参考真实公司 */
  float: number;
  /** 日均换手率（%） */
  turnover: number;
  /** 涨跌停幅度（%） */
  limitPct: number;
  board: '沪市主板' | '深市主板' | '创业板';
  exchange: 'SH' | 'SZ';
}

// 科创板（688）首笔 200 股、之后 1 股递增，与统一的“100 股一手”不同，这里不收录。
const RAW = `
600519 贵州茅台 gzmt 白酒 1420 12.56 0.25
000858 五粮液 wly 白酒 118 38.8 0.6
000568 泸州老窖 lzlj 白酒 125 14.7 0.8
600809 山西汾酒 sxfj 白酒 190 12.2 0.5
601398 工商银行 gsyh 银行 7.6 2696 0.08
600036 招商银行 zsyh 银行 43 206 0.35
601166 兴业银行 xyyh 银行 21 207 0.4
000001 平安银行 payh 银行 11.6 194 0.5
601318 中国平安 zgpa 保险 59 107 0.6
601628 中国人寿 zgrs 保险 43 208 0.1
600030 中信证券 zxzq 证券 28.5 121 1.2
300059 东方财富 dfcf 证券 24 133 2.5
601688 华泰证券 htzq 证券 21 73 1
300750 宁德时代 ndsd 电池 365 42 0.8
300014 亿纬锂能 ywln 电池 68 18.7 2.2
002594 比亚迪 byd 汽车 98 34.9 0.9
600104 上汽集团 sqjt 汽车 15.6 115 0.4
601127 赛力斯 sls 汽车 118 15 2
000625 长安汽车 caqc 汽车 12 82 1
601012 隆基绿能 ljln 光伏 18 75.7 1.8
300274 阳光电源 ygdy 光伏 165 15.8 3
600438 通威股份 twgf 光伏 21.5 45 2
600900 长江电力 cjdl 电力 27.8 240 0.3
601985 中国核电 zghd 电力 8.9 188 0.4
600276 恒瑞医药 hryy 医药 62 63.8 0.7
300760 迈瑞医疗 mryl 医药 205 12.1 0.7
603259 药明康德 ymkd 医药 96 24.6 1.5
300015 爱尔眼科 aeyk 医药 11.5 79 1.1
000538 云南白药 ynby 医药 57 17.8 0.4
002371 北方华创 bfhc 半导体 430 7.2 1.3
603501 豪威集团 hwjt 半导体 125 12 1.5
603986 兆易创新 zycx 半导体 215 6.6 3.5
002049 紫光国微 zggw 半导体 78 8.4 2
002475 立讯精密 lxjm 消费电子 58 72 2
000725 京东方A jdfa 消费电子 4.1 365 1.2
601138 工业富联 gyfl 消费电子 62 198 0.8
002415 海康威视 hkws 计算机 31 91 0.6
002230 科大讯飞 kdxf 计算机 50 21.9 2.2
600570 恒生电子 hsdz 计算机 30 18.9 2.5
300033 同花顺 ths 计算机 320 2.7 3
300308 中际旭创 zjxc 通信 480 11 3
000063 中兴通讯 zxtx 通信 40 40 3
600941 中国移动 zgyd 通信 106 9 0.9
600050 中国联通 zglt 通信 5.4 312 0.7
601899 紫金矿业 zjky 有色金属 30 206 1.1
603993 洛阳钼业 lymy 有色金属 15.5 176 1.5
600028 中国石化 zgsh 石油煤炭 5.9 955 0.15
601857 中国石油 zgsy 石油煤炭 9.2 1619 0.1
601088 中国神华 zgsh 石油煤炭 41 165 0.2
000333 美的集团 mdjt 家电 77 69 0.5
000651 格力电器 gldq 家电 40 55 0.7
600690 海尔智家 hezj 家电 26 62 0.6
600887 伊利股份 ylgf 食品农牧 28 63 0.7
603288 海天味业 htwy 食品农牧 38.5 55.6 0.3
002714 牧原股份 mygf 食品农牧 48 38 1
000002 万科A wka 地产基建 6.6 97 1.5
600048 保利发展 blfz 地产基建 7.9 119.7 1.2
601668 中国建筑 zgjz 地产基建 5.5 413 0.5
600031 三一重工 syzg 机械军工 21.5 84.7 1
300124 汇川技术 hcjs 机械军工 72 23.6 1.3
600760 中航沈飞 zhsf 机械军工 60 27.5 0.9
601888 中国中免 zgzm 旅游物流 70 19.5 1.6
002352 顺丰控股 sfkg 旅游物流 40 47 0.7
601111 中国国航 zggh 旅游物流 8.1 117 0.6
`;

export const STOCKS: readonly Stock[] = RAW.trim()
  .split('\n')
  .map((line, id) => {
    const [code, name, py, sector, anchor, float, turnover] = line.split(' ');
    const chinext = code.startsWith('3');
    const sh = code.startsWith('6');
    return {
      id,
      code,
      name,
      py,
      sector,
      anchor: +anchor,
      float: +float,
      turnover: +turnover,
      limitPct: chinext ? 20 : 10,
      board: chinext ? '创业板' : sh ? '沪市主板' : '深市主板',
      exchange: sh ? 'SH' : 'SZ',
    };
  });

const BY_CODE = new Map(STOCKS.map((s) => [s.code, s]));
export const stockOf = (code: string) => BY_CODE.get(code);
export const mustStock = (code: string): Stock => {
  const s = BY_CODE.get(code);
  if (!s) throw new Error(`未知股票代码 ${code}`);
  return s;
};

export const SECTORS: readonly string[] = [...new Set(STOCKS.map((s) => s.sector))];

export function searchStocks(query: string): Stock[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const score = (s: Stock) => {
    const name = s.name.toLowerCase();
    if (s.code === q || name === q || s.py === q) return 0;
    if (s.code.startsWith(q) || name.startsWith(q) || s.py.startsWith(q)) return 1;
    if (s.code.includes(q) || name.includes(q) || s.py.includes(q)) return 2;
    if (s.sector.includes(q)) return 3;
    return -1;
  };
  return STOCKS.map((s) => [score(s), s] as const)
    .filter(([n]) => n >= 0)
    .sort((a, b) => a[0] - b[0] || a[1].id - b[1].id)
    .map(([, s]) => s);
}
