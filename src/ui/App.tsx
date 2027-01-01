import { useEffect, useRef, useState } from 'react';
import { indexQuotes } from '../engine/market';
import { fmtDate, fmtTime, fmtWeekday } from '../engine/time';
import { useApp } from '../state/store';
import { spct, tone } from './format';
import { MarketPage } from './MarketPage';
import { PortfolioPage } from './PortfolioPage';
import { lastStock, parse, useHash } from './router';
import { Search } from './Search';
import { StockPage } from './StockPage';

export function App() {
  const hash = useHash();
  const route = parse(hash);
  const [settings, setSettings] = useState(false);
  const nav = [
    ['market', '#/', '行情'],
    ['stock', `#/stock/${route.page === 'stock' ? route.code : lastStock()}`, '个股交易'],
    ['portfolio', '#/portfolio', '资产持仓'],
  ] as const;
  const links = nav.map(([page, href, label]) => (
    <a key={page} href={href} className={route.page === page ? 'on' : ''} aria-current={route.page === page ? 'page' : undefined}>
      {label}
    </a>
  ));

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/" aria-label="沙盘，返回行情首页">
          <svg viewBox="0 0 20 20" aria-hidden><path d="M4 2v16M10 4v14M16 1v15" /><path className="g" d="M2 7h4v6H2z" /><path className="r1" d="M8 6h4v8H8z" /><path className="r2" d="M14 3h4v8h-4z" /></svg>
          沙盘
        </a>
        <nav className="nav" aria-label="主导航">{links}</nav>
        <Indices />
        <Search />
        <Clock />
        <button type="button" className="tool" onClick={() => setSettings(true)}>设置</button>
      </header>
      {route.page === 'market' && <MarketPage />}
      {route.page === 'stock' && <StockPage key={`${route.code}${route.side ?? ''}`} code={route.code} side={route.side} />}
      {route.page === 'portfolio' && <PortfolioPage />}
      <StatusBar />
      <nav className="mobile-nav" aria-label="主导航">{links}</nav>
      <Settings open={settings} onClose={() => setSettings(false)} />
      <Toasts />
    </div>
  );
}

function Indices() {
  const quotes = useApp((s) => s.quotes);
  return (
    <div className="indices" title="由本站收录的股票加权合成，与真实指数点位无关">
      {indexQuotes(quotes).map((i) => (
        <span key={i.key}>
          {i.name} <b className={`num ${tone(i.change)}`}>{i.value.toFixed(2)}</b>
          <b className={`num ${tone(i.change)}`}>{spct(i.pct)}</b>
        </span>
      ))}
    </div>
  );
}

function Clock() {
  const sec = useApp((s) => s.sec);
  return (
    <div className="clock" title="北京时间。模拟市场全天交易，每日 0 点切换交易日">
      <span className="sim">模拟行情</span>
      <time className="num">{fmtTime(sec)}</time>
    </div>
  );
}

function StatusBar() {
  const sec = useApp((s) => s.sec);
  const t1 = useApp((s) => s.t1);
  const storageOk = useApp((s) => s.storageOk);
  return (
    <footer className="status">
      <span><i className="dot" />交易中</span>
      <span className="num">{fmtDate(sec)} {fmtWeekday(sec)}</span>
      <span>{t1 ? 'T+1 已开启' : 'T+1 已关闭，当日买入可卖'}</span>
      <span>价格与成交均为本地模拟生成，不构成投资建议</span>
      {!storageOk && <span className="amber">浏览器禁止了本地存储，刷新后账户不会保留</span>}
      <Credit />
    </footer>
  );
}

const Credit = () => (
  <a className="credit" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">图表：TradingView Lightweight Charts™</a>
);

function Settings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [confirm, setConfirm] = useState<'sample' | 'cash' | null>(null);
  const t1 = useApp((s) => s.t1);
  const setT1 = useApp((s) => s.setT1);
  const reset = useApp((s) => s.reset);
  useEffect(() => {
    if (open) {
      setConfirm(null);
      ref.current?.showModal();
    } else ref.current?.close();
  }, [open]);
  return (
    <dialog ref={ref} className="settings" aria-label="设置" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="settings-in">
        <h2>设置<button type="button" className="tool" onClick={onClose}>关闭</button></h2>
        <label className="switch">
          <span>T+1 交易制度<small>开启时，当日买入的股票下一交易日才能卖出</small></span>
          <input type="checkbox" role="switch" checked={t1} onChange={(e) => setT1(e.target.checked)} />
        </label>
        <div className="reset">
          <h3>重置账户</h3>
          <p>清空当前持仓、委托和成交记录，初始资金恢复为 100 万。自选股不受影响，操作无法撤销。</p>
          {confirm ? (
            <div className="row">
              <span>{confirm === 'sample' ? '恢复示例持仓？' : '清空为 100 万现金？'}</span>
              <button type="button" className="danger" onClick={() => { reset(confirm); onClose(); }}>确认重置</button>
              <button type="button" className="tool" onClick={() => setConfirm(null)}>取消</button>
            </div>
          ) : (
            <div className="row">
              <button type="button" className="tool" onClick={() => setConfirm('sample')}>重置为示例账户</button>
              <button type="button" className="tool" onClick={() => setConfirm('cash')}>重置为 100 万空仓</button>
            </div>
          )}
        </div>
        <p className="foot">数据只保存在这台设备的浏览器里。<Credit /></p>
      </div>
    </dialog>
  );
}

function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismiss);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <button type="button" key={t.id} className={`toast ${t.tone}`} onClick={() => dismiss(t.id)} title="点击关闭">
          <b>{t.title}</b>
          {t.detail && <span>{t.detail}</span>}
        </button>
      ))}
    </div>
  );
}
