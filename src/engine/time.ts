/**
 * 引擎内所有时间都是“绝对秒”（Unix 秒）。交易日 = 北京时间自然日，用自 1970-01-01 起的天数表示。
 * 北京时间没有夏令时，固定 +8 小时即可，不依赖浏览器所在时区。
 */
export const DAY_SEC = 86_400;
export const MIN_PER_DAY = 1440;
const BJ_OFFSET = 8 * 3600;

export const dayOf = (sec: number) => Math.floor((sec + BJ_OFFSET) / DAY_SEC);
export const dayStart = (day: number) => day * DAY_SEC - BJ_OFFSET;
export const secOfDay = (sec: number) => sec - dayStart(dayOf(sec));
/** 距 1970-01-01 当周周一的整周数，周一为一周的开始。 */
export const weekOf = (day: number) => Math.floor((day + 3) / 7);

/** 图表库按 UTC 显示时间戳，传入前平移到北京时间。 */
export const toChartTime = (sec: number) => sec + BJ_OFFSET;

const p2 = (n: number) => String(n).padStart(2, '0');

export function bjParts(sec: number) {
  const d = new Date((sec + BJ_OFFSET) * 1000);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
    wd: d.getUTCDay(),
  };
}

export const fmtTime = (sec: number) => {
  const p = bjParts(sec);
  return `${p2(p.h)}:${p2(p.mi)}:${p2(p.s)}`;
};
export const fmtHm = (sec: number) => fmtTime(sec).slice(0, 5);
export const fmtDate = (sec: number) => {
  const p = bjParts(sec);
  return `${p.y}-${p2(p.mo)}-${p2(p.d)}`;
};
export const fmtMd = (sec: number) => fmtDate(sec).slice(5);
export const fmtWeekday = (sec: number) => '周' + '日一二三四五六'[bjParts(sec).wd];
